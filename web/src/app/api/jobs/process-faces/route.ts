import { secretMatches } from "@/features/photo-processing/core";
import { runFaceJobs } from "@/features/face-grouping/runner";

/**
 * POST /api/jobs/process-faces — face analysis worker for albums whose «تجميع صور الأشخاص» is on (called by pg_cron
 * via pg_net every minute while scans wait; migration 0050).
 * Auth: header `x-jobs-secret` must equal server env JOBS_SECRET (constant-time). No body, no parameters: it only
 * analyses what claim_face_scans hands out (fits a 60 s function).
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: Request): Promise<Response> {
  if (!secretMatches(req.headers.get("x-jobs-secret"), process.env.JOBS_SECRET)) {
    return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  }
  try {
    const r = await runFaceJobs();
    return Response.json({ ok: true, claimed: r.claimed, done: r.done, failed: r.failed, grouped: r.grouped, ms: r.ms }, { headers: NO_STORE });
  } catch (e) {
    console.error("[faces] worker error:", e instanceof Error ? e.message : e);
    return Response.json({ ok: false, error: "worker error" }, { status: 500, headers: NO_STORE });
  }
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST", ...NO_STORE } });
}
