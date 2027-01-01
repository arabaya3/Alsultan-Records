import { secretMatches } from "@/features/photo-processing/core";
import { runPhotoJobsIfIdle } from "@/features/photo-processing/runner";
import { runLiveIngest } from "@/features/live-upload/ingest";
import { revalidateTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";

/**
 * POST /api/jobs/live-ingest — reads the live-upload inbox (camera → SFTP → LIVE_INBOX_DIR) and adds new photos to
 * their albums, then processes them. Called every few seconds by scripts/live-ingest-watch.mjs on the same host.
 * Auth: header `x-jobs-secret` = JOBS_SECRET (constant-time), like the other job routes. No body, no parameters.
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: Request): Promise<Response> {
  if (!secretMatches(req.headers.get("x-jobs-secret"), process.env.JOBS_SECRET)) {
    return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  }
  const r = await runLiveIngest({ budgetMs: 25_000 });
  let ready = 0;
  if (r.added) {
    // Same worker as admin uploads (variants, checksum, cache expiry). pg_cron picks up anything left.
    const w = await runPhotoJobsIfIdle({ limit: 8, budgetMs: 25_000, totalMs: 25_000 }).catch(() => null);
    ready = w?.ready ?? 0;
    // Live guests must see the photo on their next refresh, not one refresh later: drop the cached album pages now
    // instead of serving them stale while they rebuild (the worker's own expiry uses "max").
    if (ready) {
      try {
        revalidateTag(TAGS.albums, { expire: 0 });
      } catch {
        /* never fail the ingest over a cache call */
      }
    }
  }
  return Response.json({ ok: !r.error, ...r, ready }, { status: r.error && r.error !== "busy" ? 503 : 200, headers: NO_STORE });
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST", ...NO_STORE } });
}
