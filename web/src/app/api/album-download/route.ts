import { z } from "zod";
import { MAX_SELECTION, startDownload } from "@/features/album-download/server";

/**
 * POST /api/album-download — a visitor asks for a ZIP of photos of one published album.
 * Body: { album: "<slug>", ids: ["<photo uuid>", …] } (2–5000 ids). Anonymous, like browsing the album.
 * The database keeps only the ids that are visible photos of that album, and limits requests per visitor
 * (album_download_start). Answers { id, total }; the page then downloads /api/album-download/<id>/part.
 */
const NO_STORE = { "Cache-Control": "no-store" };
const body = z.object({
  album: z.string().regex(/^[a-z0-9][a-z0-9-]{1,79}$/),
  ids: z.array(z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)).min(2).max(MAX_SELECTION),
});

export async function POST(req: Request): Promise<Response> {
  // a page of this site only: a cross-site form cannot post JSON, and other origins are refused
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return Response.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  if (Number(req.headers.get("content-length") ?? 0) > 400_000) return Response.json({ error: "too_large" }, { status: 413, headers: NO_STORE });
  let parsed;
  try {
    parsed = body.safeParse(await req.json());
  } catch {
    return Response.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  }
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  const r = await startDownload(parsed.data.album, [...new Set(parsed.data.ids)]);
  if (r.ok) return Response.json({ id: r.id, total: r.total }, { headers: NO_STORE });
  if (r.reason === "rate_limited") return Response.json({ error: "rate_limited" }, { status: 429, headers: { ...NO_STORE, "Retry-After": "600" } });
  if (r.reason === "nothing") return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  return Response.json({ error: "unavailable" }, { status: 503, headers: { ...NO_STORE, "Retry-After": "30" } });
}
