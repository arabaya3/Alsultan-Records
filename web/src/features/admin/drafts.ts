import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { DraftsChip } from "./Sidebar";

type Sb = Awaited<ReturnType<typeof createClient>>;

/** Site content saved as a draft (not visible to visitors), in menu order: [list page, table]. */
const SOURCES = [
  ["/admin/videos", "showcase_videos"],
  ["/admin/albums", "photo_albums"],
  ["/admin/content/packages", "packages"],
  ["/admin/content/offers", "offers"],
  ["/admin/content/announcements", "announcements"],
] as const;

/** Count of unpublished drafts for the top-bar chip; the chip links to the first list that has one. Any read error
 *  hides the chip rather than showing a wrong number. */
export async function draftsChip(sb: Sb): Promise<DraftsChip> {
  const [home, ...counts] = await Promise.all([
    // The home page draft (0048) counts as one: it is published as a whole.
    sb
      .from("home_drafts")
      .select("key", { count: "exact", head: true })
      .then(({ count, error }) => (error ? null : count ? 1 : 0)),
    ...SOURCES.map(async ([, table]) => {
      // Every source has a text `status` with a "draft" value (0047 for videos and albums); one typed shape for the loop.
      const { count, error } = await sb.from(table as "packages").select("id", { count: "exact", head: true }).eq("status", "draft");
      return error ? null : (count ?? 0);
    }),
  ]);
  if (home === null || counts.some((c) => c === null)) return null;
  const total = home + (counts as number[]).reduce((a, b) => a + b, 0);
  if (!total) return null;
  if (home) return { count: total, href: "/admin/content/home" };
  return { count: total, href: `${SOURCES[(counts as number[]).findIndex((c) => c > 0)][0]}?status=draft` };
}
