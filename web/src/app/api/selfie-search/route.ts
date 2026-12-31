import { clientIp } from "@/features/bookings/public/server";
import { searchBySelfie, SELFIE_MAX_BYTES } from "@/features/selfie-search/server";

/**
 * POST /api/selfie-search — multipart form: `image` (JPEG/PNG/WebP, ≤ 5 MB), optional `album` (slug).
 * → { ok: true, albums: [{ id, slug, title, date, photos: [{ id, width, height }] }] } | { ok: false, reason }.
 * The image is analysed in memory and discarded with the request: never stored, never logged (features/selfie-search).
 * Rate limited per visitor (selfie_search_hit, migration 0059).
 */
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };
const SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/;
const STATUS: Record<string, number> = { unavailable: 503, rate_limited: 429, too_big: 413, bad_image: 415, album: 404, no_face: 422, many_faces: 422 };

export async function POST(req: Request): Promise<Response> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > SELFIE_MAX_BYTES + 64 * 1024) return Response.json({ ok: false, reason: "too_big" }, { status: 413, headers: NO_STORE });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ ok: false, reason: "bad_image" }, { status: 400, headers: NO_STORE });
  }
  const file = form.get("image");
  const album = form.get("album");
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ ok: false, reason: "bad_image" }, { status: 400, headers: NO_STORE });
  if (file.size > SELFIE_MAX_BYTES) return Response.json({ ok: false, reason: "too_big" }, { status: 413, headers: NO_STORE });
  const slug = typeof album === "string" && album ? album : null;
  if (slug !== null && !SLUG.test(slug)) return Response.json({ ok: false, reason: "album" }, { status: 404, headers: NO_STORE });

  try {
    const r = await searchBySelfie(Buffer.from(await file.arrayBuffer()), { albumSlug: slug, ip: await clientIp() });
    return Response.json(r, { status: r.ok ? 200 : (STATUS[r.reason] ?? 400), headers: NO_STORE });
  } catch {
    // no details: an error message could carry part of the input
    console.error("[selfie] search failed");
    return Response.json({ ok: false, reason: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST", ...NO_STORE } });
}
