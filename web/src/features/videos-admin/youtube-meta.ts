"use server";

import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { isYouTubeId, youTubeWatchUrl } from "@/lib/youtube";

/**
 * Title of a YouTube video from its public oEmbed endpoint, to prefill the «العنوان» field when a link is pasted
 * (design handoff). Admin only; nothing is stored. Only the 11-char ID is sent, never user text. Returns null when
 * YouTube does not answer in time or the video is private / removed: the admin then types the title.
 * Duration needs a YouTube Data API key and is not fetched (owner decision 2026-11-30).
 */
export async function fetchYouTubeTitle(id: string): Promise<string | null> {
  if (!(await guard(ADMIN_ROLES))) return null;
  if (!isYouTubeId(id)) return null;
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(youTubeWatchUrl(id))}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { title?: unknown };
    return typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 200) : null;
  } catch {
    return null;
  }
}
