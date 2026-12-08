import { downloadStatus, isUuid } from "@/features/album-download/server";

/** GET /api/album-download/<id> — progress of a ZIP job: { status, total, sent, part, skipped }. The id is the
 *  visitor's key to the job (random, expires after two hours); nothing about the photos is returned. */
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  const s = await downloadStatus(id);
  if (!s) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  return Response.json(s, { headers: NO_STORE });
}
