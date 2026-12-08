import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { s3Read } from "@/lib/album-storage/s3";

/**
 * The bytes of one PUBLISHED photo's display copy, for a download. Same gate as GET /p/<id>/display
 * (app/p/[photoId]/[variant]/route.ts): the anon RPC album_photo_object_ref returns a path only while the photo and
 * its album are published, ready and not deleted, so it is asked again for every photo at the moment it is
 * streamed — a photo withdrawn after the visitor made the selection is not delivered. The original is never read:
 * the variant is fixed to "display" here.
 */
const BUCKET = "album-media";
const IMAGE = /^image\/(jpeg|png|webp|avif)/;
/** A display copy is ~0.1–1 MB; anything far beyond that is not one. */
export const PHOTO_MAX_BYTES = 25_000_000;

export type PhotoBytes = { data: Uint8Array; contentType: string };

async function readAll(body: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** null = not published any more, missing, or not an image: the caller skips it and tells the visitor. Throws on a
 *  storage or database error (the part fails and can be retried). */
export async function readPublishedDisplay(anon: SupabaseClient, photoId: string, signal: AbortSignal): Promise<PhotoBytes | null> {
  const { data: refs, error } = await anon.rpc("album_photo_object_ref", { p_photo_id: photoId, p_variant: "display" }).abortSignal(signal);
  if (error) throw new Error("photo lookup failed");
  const ref = (refs as { provider?: string; path?: string }[] | null)?.[0];
  const path = ref?.path;
  if (typeof path !== "string" || !path || path.includes("..") || path.startsWith("/")) return null;

  if (ref?.provider === "s3") {
    const got = await s3Read(path, { signal });
    if (got.kind !== "ok") return null;
    if (!IMAGE.test(got.contentType ?? "")) {
      void got.body.cancel().catch(() => {});
      return null;
    }
    const data = await readAll(got.body as ReadableStream<Uint8Array>, PHOTO_MAX_BYTES);
    return data ? { data, contentType: got.contentType! } : null;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("storage is not configured");
  // anonymous key: the storage policy checks publication once more
  const res = await fetch(`${url.replace(/\/$/, "")}/storage/v1/object/authenticated/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: "no-store",
    signal,
  });
  if (!res.ok || !res.body) {
    void res.body?.cancel().catch(() => {});
    if ([400, 403, 404].includes(res.status)) return null;
    throw new Error("storage read failed");
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!IMAGE.test(contentType)) {
    void res.body.cancel().catch(() => {});
    return null;
  }
  const data = await readAll(res.body, PHOTO_MAX_BYTES);
  return data ? { data, contentType } : null;
}
