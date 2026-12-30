import type { MetadataRoute } from "next";
import { getPublishedAlbums, getVideoGallery } from "@/features/public-content/gallery-queries";
import { getPublishedProjects } from "@/features/public-content/queries";
import { siteUrl } from "@/features/public-content/site";

// Public pages only (admin, portal, login, track are private and noindex). No lastmod: the public (anon) data
// has no real modification date, and stamping today's date would be misleading (docs/seo-launch.md).
const STATIC_PATHS = ["/work", "/packages", "/about", "/contact", "/book", "/faq", "/privacy", "/terms"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [projects, gallery, albums] = await Promise.all([
    getPublishedProjects(),
    getVideoGallery(),
    getPublishedAlbums(),
  ]);
  // Home as the bare origin, exactly like its canonical.
  const entries: MetadataRoute.Sitemap = [{ url: base }, ...STATIC_PATHS.map((p) => ({ url: new URL(p, base).toString() }))];
  if (projects.status === "ok") {
    for (const p of projects.data) entries.push({ url: new URL(`/work/${p.public_slug}`, base).toString() });
  }
  if (gallery.status === "ok") {
    for (const v of gallery.data.videos) entries.push({ url: new URL(`/work/v/${v.youtube_id}`, base).toString() });
  }
  if (albums.status === "ok") {
    for (const a of albums.data) if (a.photoCount > 0) entries.push({ url: new URL(`/work/albums/${a.slug}`, base).toString() });
  }
  return entries;
}
