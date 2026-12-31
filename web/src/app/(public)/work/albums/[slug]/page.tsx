import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlbumActions } from "@/components/media/gallery/AlbumGallery";
import { AlbumBrowser } from "@/components/media/gallery/AlbumBrowser";
import { photoCountLabel } from "@/components/media/gallery/AlbumCard";
import { ButtonLink } from "@/components/ui/Button";
import { Section } from "@/components/ui/Layout";
import Link from "next/link";
import { stripEmoji } from "@/lib/strip-emoji";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { photoUrl, workHref } from "@/features/public-content/gallery-model";
import { getAlbumBySlug } from "@/features/public-content/gallery-queries";
import { formatDateAr } from "@/features/public-content/labels";
import { JsonLd } from "@/components/ui/JsonLd";
import { breadcrumbJsonLd, metaDescription, pageMetadata, safeHttp } from "@/features/public-content/seo";
import { bidiDir } from "@/lib/bidi";
import { LiveRefresh } from "@/features/live-upload/LiveRefresh";

const SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/;
const ALBUMS = workHref({ tab: "photos" });

export async function generateMetadata({ params }: PageProps<"/work/albums/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const res = SLUG.test(slug) ? await getAlbumBySlug(slug) : null;
  const a = res?.status === "ok" ? res.data?.album : null;
  if (!a) return { title: "ألبومات الصور", robots: { index: false } };
  return pageMetadata({
    title: a.title,
    description: metaDescription(a.description, `${a.title} — ألبوم صور من ستوديو وتسجيلات السلطان.`),
    path: `/work/albums/${a.slug}`,
    // share image: the published cover as a small 1200×630 JPEG (WhatsApp skips big or WebP images); /og checks publication like /p
    image: a.coverId ? `/og/${a.coverId}` : null,
  });
}

async function AlbumView({ params }: { params: PageProps<"/work/albums/[slug]">["params"] }) {
  const { slug } = await params;
  if (!SLUG.test(slug) || slug.length > 120) notFound();
  const res = await getAlbumBySlug(slug);
  if (res.status === "unavailable") {
    return (
      <Section>
        <ErrorState title="تعذّر تحميل الألبوم الآن" action={<ButtonLink href={ALBUMS}>العودة للألبومات</ButtonLink>} />
      </Section>
    );
  }
  if (!res.data) notFound();
  const { album, photos, people, live } = res.data;
  const sourceUrl = safeHttp(album.source_url);
  const title = stripEmoji(album.title);
  const meta = [formatDateAr(album.event_date ?? album.published_at?.slice(0, 10) ?? album.created_at?.slice(0, 10) ?? null), photoCountLabel(photos.length)].filter(Boolean);

  return (
    <article data-album-page={album.slug}>
      <JsonLd data={breadcrumbJsonLd([{ name: "الرئيسية", path: "/" }, { name: "أعمالنا", path: "/work" }, { name: album.title, path: `/work/albums/${album.slug}` }])} />
      <section data-page-head className="mx-auto max-w-[1280px] px-5 pt-10 lg:px-10 lg:pt-[78px]">
        <Link href={ALBUMS} className="inline-flex min-h-6 items-center text-sm text-ivory-muted no-underline hover:text-gold">
          → ألبومات الصور
        </Link>
        <div className="mt-5 grid gap-6 lg:grid-cols-[8fr_4fr] lg:items-end lg:gap-12">
          <div>
            <h1 data-reveal="up" className="m-0 font-amiri text-[34px] leading-[1.3] font-bold md:text-[44px] lg:text-[56px]">
              <bdi dir={bidiDir(title)}>{title}</bdi>
            </h1>
            {album.description ? (
              <p data-reveal="up" data-delay="80" className="mt-3 mb-0 whitespace-pre-line text-ivory-2">
                {album.description}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-1.5 text-[15px] text-ivory-muted">
            <span>{meta.join(" · ")}</span>
            {live ? (
              <span data-album-live className="text-gold">
                تصوير مباشر: الصور الجديدة تظهر هنا تلقائياً
              </span>
            ) : null}
            {album.source_label ? (
              <span data-album-source>
                {sourceUrl ? (
                  <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-ivory-muted underline underline-offset-4 hover:text-gold">
                    المصدر: {album.source_label}
                  </a>
                ) : (
                  <>المصدر: {album.source_label}</>
                )}
              </span>
            ) : null}
            <AlbumActions title={album.title} canSlideshow={photos.length > 1} className="mt-1.5 !justify-start !gap-5" />
          </div>
        </div>
      </section>
      <section aria-label="صور الألبوم" className="mx-auto max-w-[1280px] px-5 pt-10 pb-14 lg:px-10 lg:pt-14 lg:pb-[140px]">
        <h2 className="sr-only">صور الألبوم</h2>
        {/* Live photography: re-read the photo list every 15 s (feature/live-event-upload). */}
        {live ? <LiveRefresh /> : null}
        {photos.length === 0 ? (
          <EmptyState title={live ? "الصور في الطريق: تظهر هنا فور التقاطها" : "لا توجد صور منشورة في هذا الألبوم بعد"} action={<ButtonLink href={ALBUMS} variant="outline">العودة للألبومات</ButtonLink>} />
        ) : (
          <AlbumBrowser
            albumTitle={album.title}
            albumSlug={album.slug}
            sourceLabel={album.source_label}
            sourceUrl={sourceUrl}
            people={people.map((p) => ({
              id: p.id,
              name: p.name,
              coverPhotoId: p.cover_photo_id,
              coverBox: p.cover_box ? ([p.cover_box[0], p.cover_box[1], p.cover_box[2], p.cover_box[3]] as const) : null,
              photoIds: p.photo_ids,
            }))}
            photos={photos.map((p) => ({
              id: p.id,
              thumb: photoUrl(p.id, "thumb"),
              display: photoUrl(p.id, "display"),
              original: photoUrl(p.id, "original"),
              width: p.width,
              height: p.height,
              alt: p.alt_text ?? "",
            }))}
          />
        )}
      </section>
    </article>
  );
}

// Resolve before streaming so unknown / unpublished albums get a real HTTP 404.
export const instant = false;

export default async function Page({ params }: PageProps<"/work/albums/[slug]">) {
  return <AlbumView params={params} />;
}
