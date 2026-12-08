import { isUuid, partResponse } from "@/features/album-download/server";

/**
 * GET /api/album-download/<id>/part — the next part of a ZIP job, streamed (Content-Disposition: attachment), so the
 * browser saves it straight to disk. One stream per job at a time; 409 when a part is already running or the job is
 * finished, 404 for an unknown or expired job. Every photo is checked for publication again as it is written.
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" };

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404, headers: NO_STORE });
  try {
    const res = await partResponse(id);
    return res ?? new Response("No part to download", { status: 409, headers: NO_STORE });
  } catch {
    return new Response("Temporarily unavailable", { status: 503, headers: { ...NO_STORE, "Retry-After": "10" } });
  }
}
