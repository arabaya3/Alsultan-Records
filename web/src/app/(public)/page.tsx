import { HomeAbout, HomeHero, HomeOfferPackages, HomeWorks, type HomeAlbum, type HomeFrame, type HomePkgTile, type HomeVideo } from "@/components/home/HomeV2";
import { HomeReviews } from "@/components/home/HomeReviews";
import { JsonLd } from "@/components/ui/JsonLd";
import { groupPackages } from "@/features/public-content/cms-model";
import { getPublishedPackages, getSiteSections } from "@/features/public-content/cms-queries";
import { bookingHref } from "@/features/public-content/contact";
import { homeAlbumPicks, homeSelection, photoUrl } from "@/features/public-content/gallery-model";
import { getPublishedAlbums, getSiteHeroPhotoIds, getVideoGallery } from "@/features/public-content/gallery-queries";
import { HOME_POSTER } from "@/features/public-content/home-content";
import { cleanVideoTitle, durationLabel } from "@/features/public-content/labels";
import { getApprovedReviews, getBusinessSettings, getHeroMediaCounts } from "@/features/public-content/queries";
import { heroCounter, heroCounterLabel } from "@/features/public-content/hero-counters";
import { localBusinessJsonLd, pageMetadata, websiteJsonLd } from "@/features/public-content/seo";
import { packagePath } from "@/lib/site-targets";
import { stripEmoji } from "@/lib/strip-emoji";

export const metadata = pageMetadata({
  description: "ستوديو وتسجيلات السلطان في ميثلون – جنين. نوثّق أعراسكم ومناسباتكم بالصوت والصورة: تصوير فوتوغرافي، أفلام أعراس وDJ.",
  path: "/",
});

const DEFAULT_LABEL = "ستوديو وتسجيلات السلطان · ميثلون — جنين";
const photos = (n: number) => `${n} صورة`;

/**
 * Home page, redesign v2 «الكادر» (design_handoff_sultan_v2): hero with the three newest album covers, «من نحن»,
 * the works (latest videos + four newest albums), and the package groups (offers are off the public site since 2026-12-30). The layout is fixed
 * by the design; the data is the site's own:
 *   hero     — «الصفحة الرئيسية»: title (empty = the design's two-line title), the line above it (hero subtitle, empty =
 *              the studio and place), the WhatsApp label; covers of the three most recently published albums;
 *   counters — the owner's starting numbers that grow with published items (0042), Latin digits;
 *   videos   — the «من أعمالنا» picks (site_sections.featured_ids), else the newest; three of them;
 *   packages — the published groups with their counts.
 */
export default async function HomePage() {
  const [settings, gallery, sections, albums, heroCounts, packages, heroIds, reviews] = await Promise.all([
    getBusinessSettings(),
    getVideoGallery(),
    getSiteSections(),
    getPublishedAlbums(),
    getHeroMediaCounts(),
    getPublishedPackages(),
    getSiteHeroPhotoIds(),
    getApprovedReviews(6),
  ]);
  const s = settings.status === "ok" ? settings.data : null;
  const counts = heroCounts.status === "ok" ? heroCounts.data : null;
  const g = gallery.status === "ok" ? gallery.data : null;
  const published = albums.status === "ok" ? albums.data.filter((a) => a.photoCount > 0 && a.coverId) : [];
  const pkgs = packages.status === "ok" ? packages.data : [];

  // Hero
  const custom = s?.hero_title?.trim() && s.hero_title.trim() !== HOME_POSTER.titleLines.join(" ") ? stripEmoji(s.hero_title.trim()) : null;
  const title = custom ?? (
    <>
      <span className="lg:whitespace-nowrap">وراء كل مناسبة</span>{" "}
      <br />
      {/* Not nowrap: at 96px this line is wider than the title column and ran under the hero frames. */}
      حكاية <span className="font-normal text-gold-light">تستحق أن تُروى</span>
    </>
  );
  // Centre frame: the saved hero photo («الواجهة»: a chosen photo or the newest album's cover); the two small frames: the
  // next newest album covers. Each links to its album.
  const heroId = heroIds[0] ?? null;
  const picks = sections.find((x) => x.key === "albums")?.featured ?? [];
  const heroAlbum = heroId ? (published.find((a) => a.coverId === heroId) ?? null) : null;
  const rest = published.filter((a) => a.coverId !== heroId);
  const frames: HomeFrame[] = [
    ...(heroId ? [{ href: heroAlbum ? `/work/albums/${heroAlbum.slug}` : "/work?tab=photos", src: photoUrl(heroId, "display"), caption: heroAlbum ? photos(heroAlbum.photoCount) : "" }] : []),
    ...homeAlbumPicks(rest, picks, heroId ? 2 : 3).map((a) => ({ href: `/work/albums/${a.slug}`, src: photoUrl(a.coverId!, "display"), caption: photos(a.photoCount) })),
  ];

  // Counters
  const stats = [
    { key: "photos", value: heroCounter(s?.hero_stat_photos ?? null, s?.hero_stat_photos_since ?? null, counts?.photos ?? null), label: "صورة وثقناها" },
    { key: "videos", value: heroCounter(s?.hero_stat_videos ?? null, s?.hero_stat_videos_since ?? null, counts?.videos ?? null), label: "فيديو من مناسباتكم" },
  ].flatMap((x) => (x.value == null ? [] : [{ key: x.key, value: heroCounterLabel(x.value), label: x.label }]));

  // Works
  const worksCfg = sections.find((x) => x.key === "works");
  const videos: HomeVideo[] = (g ? homeSelection(g, 3, worksCfg?.featured ?? []) : []).map((v) => ({
    id: v.youtube_id,
    href: `/work/v/${v.youtube_id}`,
    title: stripEmoji(cleanVideoTitle(v.title)),
    cats: v.categories.map((c) => c.title).join(" · "),
    dur: durationLabel(v.duration_seconds),
  }));
  const albumList: HomeAlbum[] = homeAlbumPicks(published, picks, 4).map((a) => ({
    slug: a.slug,
    href: `/work/albums/${a.slug}`,
    src: photoUrl(a.coverId!, "display"),
    thumb: photoUrl(a.coverId!, "thumb"),
    title: stripEmoji(a.title),
    count: photos(a.photoCount),
  }));

  // The offers section is off the public site (owner, 2026-12-30): the home shows the package groups only.
  const tiles: HomePkgTile[] = groupPackages(pkgs)
    .slice(0, 4)
    .map((grp) => ({ href: packagePath(grp.items[0].slug), label: grp.label ?? "بكجات أخرى", n: grp.items.length }));

  return (
    <>
      <JsonLd data={websiteJsonLd()} />
      {s ? <JsonLd data={localBusinessJsonLd(s)} /> : null}
      <HomeHero
        label={s?.hero_subtitle?.trim() || DEFAULT_LABEL}
        title={title}
        frames={frames}
        whatsappHref={bookingHref(s)}
        ctaLabel={s?.hero_primary_label?.trim() || HOME_POSTER.cta}
      />
      <HomeAbout stats={stats} />
      <HomeWorks videos={videos} albums={albumList} />
      <HomeOfferPackages offer={null} tiles={tiles} />
      <HomeReviews reviews={reviews.status === "ok" ? reviews.data : []} />
    </>
  );
}
