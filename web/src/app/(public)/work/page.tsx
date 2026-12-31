import Link from "next/link";
import { cacheTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";
import { Suspense } from "react";
import { AlbumCard } from "@/components/media/gallery/AlbumCard";
import { matchesSearch } from "@/features/public-content/search-text";
import { AlbumFilter } from "@/components/media/gallery/AlbumFilter";
import { ProjectTile } from "@/components/media/ProjectTile";
import { ReelsViewer, type Reel } from "@/components/media/reels/ReelsViewer";
import { YouTubeCard } from "@/components/media/youtube/YouTubeCard";
import { FadeRise } from "@/components/motion/Reveal";
import { buttonClasses } from "@/components/ui/Button";
import { Section, SectionHeading } from "@/components/ui/Layout";
import { PageHead } from "@/components/ui/PageHead";
import {
  EmptyState,
  ErrorState,
  Skeleton,
  TileGridSkeleton,
} from "@/components/ui/States";
import { WhatsAppCta } from "@/components/ui/WhatsAppCta";
import { getAlbumCategories } from "@/features/public-content/cms-queries";
import {
  filterVideos,
  isWork,
  promoVideos,
  paginate,
  parseWorkQuery,
  toCardVideo,
  workHref,
  type WorkQuery,
} from "@/features/public-content/gallery-model";
import {
  getPublishedAlbums,
  getReelFiles,
  getVideoGallery,
} from "@/features/public-content/gallery-queries";
import {
  durationLabel,
  eventTypeLabel,
  formatDateAr,
} from "@/features/public-content/labels";
import {
  getBusinessSettings,
  getPublishedProjects,
} from "@/features/public-content/queries";
import { bookingHref } from "@/features/public-content/contact";
import { ChipScroller } from "@/components/ui/ChipScroller";
import { pageMetadata, safeHttp } from "@/features/public-content/seo";

export const metadata = pageMetadata({
  title: "أعمالنا",
  description:
    "فيديوهات وألبومات صور من أعراس ومناسبات وثّقها ستوديو وتسجيلات السلطان.",
  path: "/work",
});

const LEAD_GENERIC = "فيديوهات وصور من أعراس ومناسبات وثّقناها.";

/* v2 tabs (18/500, a 2px gold underline that grows from the right) and filter chips (40px, gold when selected).
   Each is a real, shareable URL (server-rendered). */
const tabCls = (active: boolean) =>
  `relative inline-flex min-h-11 items-center pb-4 text-lg font-medium no-underline transition-colors ${active ? "text-ivory" : "text-ivory-muted hover:text-ivory"}`;
const tabLine = (active: boolean) =>
  `absolute inset-x-0 -bottom-px h-0.5 origin-right bg-gold transition-transform duration-[240ms] ease-[cubic-bezier(.2,.7,.2,1)] ${active ? "scale-x-100" : "scale-x-0"}`;
const chipCls = (active: boolean) =>
  `inline-flex h-10 min-h-10 items-center rounded-full border px-[18px] text-[15px] whitespace-nowrap no-underline transition-colors ${
    active
      ? "border-gold bg-gold text-night hover:text-night"
      : "border-[rgb(236_226_208/0.22)] text-ivory hover:border-gold hover:text-gold"
  }`;
const linkCls = buttonClasses({ variant: "link" });
/** Smooth swap when the category / page changes: the keyed list fades and rises in (CSS @starting-style;
 *  neutralized by prefers-reduced-motion in globals.css). */
const swapCls =
  "transition-[opacity,translate] duration-500 ease-out starting:translate-y-2 starting:opacity-0";

function Tabs({ tab, promos }: { tab: WorkQuery["tab"]; promos: boolean }) {
  const item = (t: WorkQuery["tab"], label: string) => (
    <li>
      <Link
        href={workHref({ tab: t })}
        aria-current={tab === t ? "page" : undefined}
        data-work-tab={t}
        className={tabCls(tab === t)}
      >
        {label}
        <span aria-hidden="true" className={tabLine(tab === t)} />
      </Link>
    </li>
  );
  return (
    <nav aria-label="نوع الأعمال" className="mb-7">
      <ul className="m-0 flex list-none gap-7 border-b border-[rgb(236_226_208/0.14)] p-0 lg:gap-10">
        {/* owner's order (2026-12-10): albums first; /work without a tab opens the albums (2026-12-18) */}
        {item("photos", "ألبومات الصور")}
        {item("videos", "الفيديوهات")}
        {promos || tab === "promos" ? item("promos", "البروموهات") : null}
      </ul>
    </nav>
  );
}

function GridSkeleton({ ratio = "aspect-video" }: { ratio?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="جارِ التحميل"
      className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i}>
          <Skeleton className={`${ratio} rounded-lg`} />
          <Skeleton className="mt-3 h-5 w-3/4" />
        </div>
      ))}
    </div>
  );
}

type ReelSource = { id: string; youtube_id: string; title: string };
function toReels(
  list: ReelSource[],
  files: Map<string, { width: number | null; height: number | null }>,
  inquiry: (v: ReelSource) => string | null,
): Reel[] {
  return list.map((v) => {
    const f = files.get(v.id);
    return {
      id: v.id,
      youtubeId: v.youtube_id,
      title: v.title,
      inquiryHref: inquiry(v),
      file: f ? { src: `/r/${v.id}`, width: f.width, height: f.height } : null,
    };
  });
}
const withReel = (base: string, id: string) =>
  `${base}${base.includes("?") ? "&" : "?"}reel=${encodeURIComponent(id)}`;

async function Videos({ q }: { q: WorkQuery }) {
  const [res, settings, files] = await Promise.all([
    getVideoGallery(),
    getBusinessSettings(),
    getReelFiles(),
  ]);
  if (res.status === "unavailable")
    return <ErrorState action={<WhatsAppCta />} />;
  const g = res.data;
  if (g.videos.length === 0) {
    return (
      <EmptyState
        title="نجهّز معرض الأعمال"
        body="ننشر مقاطع من أعمالنا هنا قريباً. إلى ذلك الحين، يسعدنا نحكي معك عن مناسبتك."
        action={<WhatsAppCta />}
      />
    );
  }
  const channel =
    settings.status === "ok"
      ? safeHttp(settings.data?.youtube_url ?? null)
      : null;
  const active = q.cat
    ? (g.categories.find((c) => c.slug === q.cat) ?? null)
    : null;
  // Unfiltered: every published YouTube work, including the one flagged is_promo (a real work, no longer featured).
  const inCat = active ? filterVideos(g, active.slug) : g.videos.filter(isWork);
  // Search by groom name, town, occasion or year: every word must appear in the title, description or category.
  const catTitles = (v: (typeof inCat)[number]) => g.categories.filter((c) => filterVideos(g, c.slug).some((x) => x.id === v.id)).map((c) => c.title).join(" ");
  const list = q.q ? inCat.filter((v) => matchesSearch([v.title, v.description, catTitles(v), v.published_at?.slice(0, 4)].filter(Boolean).join(" "), q.q!)) : inCat;
  const { shown, page, hasMore, total } = paginate(
    q.cat && !active ? [] : list,
    q.page,
  );
  // Same launch gate as the promos. Every video of the current filter, not only the loaded page.
  const reelsOn = process.env.REELS_VIEWER === "1";
  const s = settings.status === "ok" ? settings.data : null;
  const base = workHref({ cat: active?.slug ?? null, q: q.q });
  const reels = toReels(list, files, (v) =>
    bookingHref(s, `مرحبا، شفت الفيديو «${v.title}» وبدي أستفسر`),
  );

  return (
    <>
      {g.categories.length ? (
        <nav aria-label="تصنيفات الفيديو" className="mb-12">
          <ChipScroller>
            <li>
              <Link
                href={workHref({})}
                scroll={false}
                aria-current={!q.cat ? "page" : undefined}
                data-cat-chip=""
                className={chipCls(!q.cat)}
              >
                الكل
              </Link>
            </li>
            {g.categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={workHref({ cat: c.slug })}
                  scroll={false}
                  aria-current={active?.slug === c.slug ? "page" : undefined}
                  data-cat-chip={c.slug}
                  className={chipCls(active?.slug === c.slug)}
                >
                  {c.title}
                </Link>
              </li>
            ))}
          </ChipScroller>
        </nav>
      ) : null}

      {/* Plain GET form: works without JavaScript; keeps the chosen category. */}
      <form role="search" action="/work" method="get" className="mb-10 flex flex-wrap items-end gap-3" data-video-search>
        <input type="hidden" name="tab" value="videos" />
        {active ? <input type="hidden" name="cat" value={active.slug} /> : null}
        <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-sm text-ivory-muted">
          ابحث في الفيديوهات
          <input name="q" type="search" maxLength={80} defaultValue={q.q ?? ""} placeholder="اسم العريس، البلدة، السنة…" className="min-h-11 rounded-sm border border-hairline bg-surface px-3 text-base text-ivory placeholder:text-ivory-muted focus:border-gold focus:outline-none" />
        </label>
        <button type="submit" className="min-h-11 rounded-sm bg-gold px-5 font-semibold text-night-deep hover:opacity-90">بحث</button>
        {q.q ? <Link href={workHref({ cat: active?.slug ?? null })} className="inline-flex min-h-11 items-center text-sm text-gold no-underline">مسح البحث</Link> : null}
      </form>

      {reelsOn && list.length ? <ReelsViewer reels={reels} /> : null}

      <h2 className="sr-only">
        {active ? `فيديوهات: ${active.title}` : "كل الفيديوهات"}
      </h2>
      <div key={`${active?.slug ?? "all"}-${page}`} className={swapCls}>
        {shown.length === 0 ? (
          <div className="py-24 text-center">
            <p className="m-0 font-amiri text-[36px] font-bold">
              {q.q ? "لا توجد فيديوهات مطابقة للبحث" : "لا توجد فيديوهات في هذا التصنيف بعد"}
            </p>
            <Link
              href="/work?tab=videos"
              className="mt-3 inline-block text-gold no-underline"
            >
              عرض كل الفيديوهات ←
            </Link>
          </div>
        ) : (
          <ul
            data-video-grid
            className="m-0 grid list-none items-start gap-x-6 gap-y-12 p-0 sm:grid-cols-2 lg:grid-cols-3"
          >
            {shown.map((v, i) => {
              const large =
                !active && page === 1 && i === 0 && shown.length > 2;
              return (
                <li
                  key={v.id}
                  className={
                    large ? "lg:col-span-2 lg:row-span-2 lg:self-stretch" : ""
                  }
                  data-large={large ? "1" : undefined}
                >
                  <YouTubeCard
                    video={toCardVideo(v, durationLabel(v.duration_seconds))}
                    priority={page === 1 && i < 3}
                    large={large}
                    reelHref={reelsOn ? withReel(base, v.id) : undefined}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-[72px] flex flex-col items-center gap-3">
        {hasMore ? (
          <Link
            href={workHref({ cat: active?.slug ?? null, q: q.q, page: page + 1 })}
            scroll={false}
            data-load-more
            className="flex h-[52px] w-full items-center justify-center rounded-[2px] border border-[rgb(237_230_214/0.3)] px-8 text-ivory no-underline hover:border-gold hover:text-gold sm:w-auto"
          >
            تحميل المزيد
          </Link>
        ) : null}
        <p
          role="status"
          className="m-0 text-center text-sm text-ivory-muted"
          data-shown-count={shown.length}
        >
          {total ? `عرض ${shown.length} من ${total}` : ""}
          {total && channel ? " · " : ""}
          {channel ? (
            <a
              href={channel}
              target="_blank"
              rel="noopener noreferrer"
              className="text-gold no-underline"
            >
              المزيد على قناتنا في YouTube ←
            </a>
          ) : null}
        </p>
      </div>
    </>
  );
}

/** Promos (role promo/both), separate from the occasion categories. Pinned first (query order). */
async function Promos() {
  const [res, settings, files] = await Promise.all([
    getVideoGallery(),
    getBusinessSettings(),
    getReelFiles(),
  ]);
  if (res.status === "unavailable")
    return <ErrorState action={<WhatsAppCta />} />;
  const list = promoVideos(res.data);
  if (!list.length) {
    return (
      <EmptyState
        title="لا توجد بروموهات منشورة بعد"
        body="ننشر البروموهات هنا حال جاهزيتها."
        action={
          <Link href="/work" className={linkCls}>
            كل الأعمال
          </Link>
        }
      />
    );
  }
  // Launch gate: the vertical viewer stays OFF until real YouTube playback is verified on phones (set REELS_VIEWER=1).
  const reelsOn = process.env.REELS_VIEWER === "1";
  const s = settings.status === "ok" ? settings.data : null;
  const reels = toReels(list, files, (v) =>
    bookingHref(s, `مرحبا، شفت البرومو «${v.title}» على موقعكم وحاب أستفسر.`),
  );
  return (
    <>
      <h2 className="sr-only">البروموهات</h2>
      {reelsOn ? <ReelsViewer reels={reels} /> : null}
      <ul
        data-promo-grid
        className={`grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 ${swapCls}`}
      >
        {list.map((v, i) => (
          <li key={v.id} className="h-full">
            <YouTubeCard
              video={{
                ...toCardVideo(v, durationLabel(v.duration_seconds)),
                categories: [],
              }}
              priority={i < 3}
              reelHref={
                reelsOn
                  ? withReel(workHref({ tab: "promos" }), v.id)
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Year of the occasion, else of publishing (for the year filter). */
const albumYear = (a: {
  event_date: string | null;
  published_at?: string | null;
  created_at?: string | null;
}) =>
  (a.event_date ?? a.published_at ?? a.created_at ?? "").slice(0, 4) || null;

async function Albums({ cat }: { cat: string | null }) {
  const [res, categories] = await Promise.all([
    getPublishedAlbums(),
    getAlbumCategories(),
  ]);
  if (res.status === "unavailable")
    return (
      <ErrorState title="تعذّر تحميل الألبومات الآن" action={<WhatsAppCta />} />
    );
  const all = res.data.filter((a) => a.photoCount > 0);
  if (!all.length)
    return (
      <EmptyState
        title="لا توجد ألبومات منشورة بعد"
        body="ننشر ألبومات صور من مناسباتنا هنا حال جاهزيتها."
      />
    );
  const used = categories.filter((c) =>
    all.some((a) => a.category_id === c.id),
  );
  const active = cat ? (used.find((c) => c.slug === cat) ?? null) : null;
  const albums = active
    ? all.filter((a) => a.category_id === active.id)
    : cat
      ? []
      : all;
  return (
    <>
      {used.length ? (
        <nav aria-label="تصنيفات الألبومات" className="mb-2">
          <ChipScroller>
            <li>
              <Link
                href={workHref({ tab: "photos" })}
                scroll={false}
                aria-current={!cat ? "page" : undefined}
                data-album-cat-chip=""
                className={chipCls(!cat)}
              >
                الكل
              </Link>
            </li>
            {used.map((c) => (
              <li key={c.id}>
                <Link
                  href={workHref({ tab: "photos", cat: c.slug })}
                  scroll={false}
                  aria-current={active?.id === c.id ? "page" : undefined}
                  data-album-cat-chip={c.slug}
                  className={chipCls(active?.id === c.id)}
                >
                  {c.title}
                </Link>
              </li>
            ))}
          </ChipScroller>
        </nav>
      ) : null}
      <h2 className="sr-only">ألبومات الصور</h2>
      <p className="mt-0 mb-6 text-[15px] text-ivory-muted">
        بتدوّر على صورك؟{" "}
        <Link href="/my-photos" data-albums-my-photos className="font-medium text-gold underline-offset-8 hover:underline">
          شاهد كل صورك بسيلفي واحد ←
        </Link>
      </p>
      <AlbumFilter
        years={
          [...new Set(albums.map(albumYear).filter(Boolean))]
            .sort()
            .reverse() as string[]
        }
      >
        <div key={active?.slug ?? "all"} className={swapCls}>
          {!albums.length ? (
            <EmptyState
              title="لا توجد ألبومات في هذا التصنيف"
              body="جرّب تصنيفاً آخر أو اعرض كل الألبومات."
              action={
                <Link href={workHref({ tab: "photos" })} className={linkCls}>
                  عرض الكل
                </Link>
              }
            />
          ) : null}
          <ul
            data-album-grid
            className="m-0 mt-14 grid list-none grid-cols-2 items-start gap-x-3.5 gap-y-6 p-0 sm:gap-x-6 lg:grid-cols-4"
          >
            {albums.map((a, i) => (
              <li
                key={a.id}
                className={i % 2 ? "lg:mt-[72px]" : ""}
                data-search={[
                  a.title,
                  a.description,
                  categories.find((c) => c.id === a.category_id)?.title,
                  albumYear(a),
                ]
                  .filter(Boolean)
                  .join(" ")}
                data-year={albumYear(a) ?? ""}
              >
                <AlbumCard album={a} priority={i < 4} delay={(i % 4) * 120} />
              </li>
            ))}
          </ul>
        </div>
      </AlbumFilter>
    </>
  );
}

async function WorkBody({
  searchParams,
}: {
  searchParams: PageProps<"/work">["searchParams"];
}) {
  const q = parseWorkQuery(await searchParams);
  return <WorkContent tab={q.tab} cat={q.cat} page={q.page} q={q.tab === "videos" ? q.q : null} />;
}

/** The query-dependent body, cached per (tab, cat, page): the page reads searchParams so it renders per request,
 *  but the render itself is a cache hit until an admin change expires these tags (Vercel Hobby CPU budget). */
async function WorkContent({ tab, cat, page, q: search }: WorkQuery) {
  "use cache";
  // No explicit cacheLife on purpose: the lifetime comes from the reads inside (hours when they succeed, minutes
  // after a failed read), so a database blip is not cached here for an hour.
  cacheTag(TAGS.videos, "video-categories", TAGS.albums, TAGS.business);
  const q: WorkQuery = { tab, cat, page, q: search ?? null };
  const gallery = await getVideoGallery();
  const hasPromos =
    gallery.status === "ok" && promoVideos(gallery.data).length > 0;
  return (
    <>
      <Tabs tab={q.tab} promos={hasPromos} />
      {q.tab === "photos" ? (
        <Suspense fallback={<GridSkeleton ratio="aspect-[2/3]" />}>
          <Albums cat={q.cat} />
        </Suspense>
      ) : q.tab === "promos" ? (
        <Suspense fallback={<GridSkeleton />}>
          <Promos />
        </Suspense>
      ) : (
        <Suspense fallback={<GridSkeleton />}>
          <Videos q={q} />
        </Suspense>
      )}
    </>
  );
}

async function Projects() {
  const projects = await getPublishedProjects();
  if (projects.status === "unavailable") {
    return (
      <Section tone="darker">
        <p role="status" className="text-ivory-muted">
          تعذّر تحميل المشاريع المختارة الآن.
        </p>
      </Section>
    );
  }
  if (!projects.data.length) return null;
  return (
    <Section tone="darker" labelledBy="projects-title">
      <SectionHeading
        id="projects-title"
        title="مشاريع مختارة"
        align="center"
      />
      <ul className="grid gap-6 md:grid-cols-2">
        {projects.data.map((p, i) => (
          <FadeRise as="li" key={p.id} delay={(i % 2) * 80}>
            <ProjectTile
              href={`/work/${p.public_slug}`}
              title={p.title}
              meta={
                [
                  eventTypeLabel(p.event_type),
                  p.city,
                  formatDateAr(p.event_date),
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
              media={p.cover}
              ratioClassName="aspect-[4/3]"
            />
          </FadeRise>
        ))}
      </ul>
    </Section>
  );
}

export default function WorkPage(props: PageProps<"/work">) {
  return (
    <>
      <PageHead title="أعمالنا" lead={LEAD_GENERIC} />
      <section
        aria-label="الأعمال"
        className="mx-auto max-w-[1280px] px-5 pb-14 lg:px-10 lg:pb-[140px]"
      >
        <Suspense fallback={<GridSkeleton />}>
          <WorkBody searchParams={props.searchParams} />
        </Suspense>
      </section>
      {/* Published + consented event case studies; hidden when there are none. */}
      <Suspense
        fallback={
          <Section tone="darker">
            <TileGridSkeleton />
          </Section>
        }
      >
        <Projects />
      </Suspense>
    </>
  );
}
