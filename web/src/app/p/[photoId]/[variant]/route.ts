import "server-only";
import { getPublicClient } from "@/features/public-content/client";
import { PHOTO_VARIANTS } from "@/features/public-content/gallery-model";
import { s3Read } from "@/lib/album-storage/s3";

/**
 * Published album photos: GET /p/{photoId}/{thumb|display|original}. Since the owner's decision of 2026-12-20 the
 * uploaded original is served unchanged (with its camera metadata) for the viewer; only originals on S3 can be, as
 * the storage policies on Supabase were not widened. Browser-viewable types only (JPEG/PNG/WebP/AVIF), else 404.
 *
 * `album-media` is a private bucket. Every request:
 *   1. Authorization, in ONE database round trip: the anon RPC public.album_photo_object_ref(id, variant) (migration
 *      0032, SECURITY DEFINER) returns the store and variant path only while the photo is published, ready and not
 *      deleted AND its album is published, not archived and not deleted. No row → 404. Its conditions are the anon
 *      RLS policy album_photos_public_read's (+ the variant), so a separate RLS read of the row added nothing; the
 *      pgTAP test 98l_album_photo_ref_matches_rls.sql fails if the two ever disagree. Paths are not anon-selectable
 *      columns, so no secret key is needed for the check. The variant is whitelisted to thumb|display|original
 *      BEFORE the call (and again inside the function, migration 0053).
 *   2. downloads the object: on Supabase with the ANONYMOUS key (the storage policy re-checks publication in the
 *      database); on S3 with the server's keys, which is why step 1 must have passed first.
 *   3. streams the bytes.
 *
 * Cache (owner requirement: a withdrawn photo must stop loading): `private, no-cache` + the object's ETag. The
 * browser may keep a copy but must ask again before reusing it, and every ask runs steps 1–2, so after
 * unpublishing, the next request or page reload gets 404 (no 5-minute window). An unchanged photo costs a 304
 * without the bytes. Shared/CDN caches never store it. A picture already on a visitor's screen, or a copy they
 * saved, cannot be taken back — no cache policy can do that.
 *
 * Failures are told apart, all `no-store` so nothing wrong is ever cached:
 *   404 not published / not found (also a missing object)   503 database or storage error   504 timed out.
 * One deadline (DEADLINE_MS) covers the database checks and storage's response headers; streaming the bytes
 * after that is not cut off.
 */
const CACHE_OK = "private, no-cache";
const OK_HEADERS = {
  "Cache-Control": CACHE_OK,
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const DEADLINE_MS = 8000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = "album-media";

function fail(status: 404 | 503 | 504): Response {
  const body = status === 404 ? "Not found" : status === 504 ? "Timed out" : "Temporarily unavailable";
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "CDN-Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      ...(status === 404 ? {} : { "Retry-After": "5" }),
    },
  });
}

const isAbort = (e: unknown) => e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError");
/** Supabase query errors carry the abort as a message/code rather than throwing. */
const abortedError = (e: { message?: string; code?: string } | null, signal: AbortSignal) =>
  signal.aborted || /abort/i.test(e?.message ?? "") || e?.code === "20";

export async function GET(req: Request, ctx: { params: Promise<{ photoId: string; variant: string }> }): Promise<Response> {
  const { photoId, variant } = await ctx.params;
  if (!UUID.test(photoId) || !(PHOTO_VARIANTS as readonly string[]).includes(variant)) return fail(404);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const anon = getPublicClient();
  if (!anon || !url || !anonKey) return fail(503);

  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), DEADLINE_MS);
  try {
    // 1. Authorization + path in one call: no row unless the photo and its album are published (see above).
    const { data: refs, error: refError } = await anon
      .rpc("album_photo_object_ref", { p_photo_id: photoId, p_variant: variant })
      .abortSignal(deadline.signal);
    if (refError) return fail(abortedError(refError, deadline.signal) ? 504 : 503);
    const path = refs?.[0]?.path;
    if (typeof path !== "string" || !path || path.includes("..") || path.startsWith("/")) return fail(404);

    const inm = req.headers.get("if-none-match");
    if (refs?.[0]?.provider === "s3") {
      const headers = new Headers(OK_HEADERS);
      let got;
      try {
        got = await s3Read(path, { ifNoneMatch: inm, signal: deadline.signal });
      } catch (e) {
        return fail(isAbort(e) || deadline.signal.aborted ? 504 : 503);
      }
      clearTimeout(timer);
      if (got.kind === "missing") return fail(404);
      if (got.kind === "not-modified") {
        if (got.etag) headers.set("etag", got.etag);
        return new Response(null, { status: 304, headers });
      }
      if (got.contentLength !== undefined) headers.set("content-length", String(got.contentLength));
      if (got.etag) headers.set("etag", got.etag);
      if (got.lastModified) headers.set("last-modified", got.lastModified.toUTCString());
      if (!/^image\/(jpeg|png|webp|avif)/.test(got.contentType ?? "")) {
        void got.body.cancel().catch(() => {});
        return fail(404);
      }
      headers.set("content-type", got.contentType!);
      return new Response(got.body, { status: 200, headers });
    }

    // 2. Bytes with the anonymous key (storage policy re-checks). A conditional request lets storage answer 304.
    const objectUrl = `${url.replace(/\/$/, "")}/storage/v1/object/authenticated/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
    let upstream: Response;
    try {
      upstream = await fetch(objectUrl, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, ...(inm ? { "If-None-Match": inm } : {}) },
        cache: "no-store",
        signal: deadline.signal,
      });
    } catch (e) {
      return fail(isAbort(e) || deadline.signal.aborted ? 504 : 503);
    }
    clearTimeout(timer); // headers arrived: the stream itself is not cut off

    const headers = new Headers(OK_HEADERS);
    if (upstream.status === 304) {
      void upstream.body?.cancel().catch(() => {});
      const etag = upstream.headers.get("etag");
      if (etag) headers.set("etag", etag);
      return new Response(null, { status: 304, headers });
    }
    if (!upstream.ok || !upstream.body) {
      // Never await the cancel: an error body must not hold the response open.
      void upstream.body?.cancel().catch(() => {});
      // Storage answers a missing / not-allowed object with 400/403/404 → not found. 5xx and the rest → unavailable.
      return fail([400, 403, 404].includes(upstream.status) ? 404 : 503);
    }
    for (const h of ["content-type", "content-length", "etag", "last-modified"]) {
      const val = upstream.headers.get(h);
      if (val) headers.set(h, val);
    }
    const ct = headers.get("content-type") ?? "";
    if (!/^image\/(jpeg|png|webp|avif)/.test(ct)) {
      void upstream.body.cancel().catch(() => {});
      return fail(404);
    }
    return new Response(upstream.body, { status: 200, headers });
  } catch (e) {
    return fail(isAbort(e) || deadline.signal.aborted ? 504 : 503);
  } finally {
    clearTimeout(timer);
  }
}
