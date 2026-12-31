import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allRows } from "@/lib/supabase/all-rows";
import { analysePhoto } from "@/features/face-grouping/model";
import { embeddingFromDb } from "@/features/face-grouping/geometry";
import { getFormRpcClient, hashIp } from "@/features/bookings/public/server";
import { groupByAlbum, imageKind, matchSelfie, pickSelfieFace, type StoredFace } from "./match";

/**
 * «لاقي صوري» (one album) and «شاهد كل صورك» (every album): a visitor's selfie → their published photos.
 *
 * Privacy (owner decision 2026-12-31):
 *   - The selfie is only ever a Buffer in this request: decoded and analysed in memory (sharp + ONNX, face-grouping/
 *     model.ts), never written to disk, the database, storage or a log line. Nothing about it is kept after the
 *     response; the buffer and its vector go out of scope with the request.
 *   - Stored face vectors are read through selfie_search_faces (migration 0059, service_role only), which returns
 *     faces of PUBLIC photos only: published, ready photos of published, non-archived, non-deleted albums whose
 *     studio turned on face grouping (recorded consent) and the public «الأشخاص» view; faces in hidden groups never.
 *   - The response holds photo ids (shown through /p/<id>/thumb|display, which re-checks publication), sizes and
 *     album titles. No vector, box or score leaves the server.
 */

export const SELFIE_MAX_BYTES = 5 * 1024 * 1024;

type Untyped = SupabaseClient;
export type SelfiePhoto = { id: string; width: number | null; height: number | null };
export type SelfieAlbum = { id: string; slug: string; title: string; date: string | null; photos: SelfiePhoto[] };
export type SelfieResult =
  | { ok: true; albums: SelfieAlbum[] }
  | { ok: false; reason: "unavailable" | "rate_limited" | "bad_image" | "too_big" | "no_face" | "many_faces" | "album" };

type FaceRow = { album_id: string; photo_id: string; embedding: unknown };
type AlbumRow = { id: string; slug: string; title: string; event_date: string | null; published_at: string | null };
type PhotoRow = { id: string; width: number | null; height: number | null };

export async function searchBySelfie(input: Buffer, opts: { albumSlug: string | null; ip: string }): Promise<SelfieResult> {
  if (input.length > SELFIE_MAX_BYTES) return { ok: false, reason: "too_big" };
  if (!imageKind(input)) return { ok: false, reason: "bad_image" };
  const sb = (await getFormRpcClient()) as unknown as Untyped | null;
  if (!sb) return { ok: false, reason: "unavailable" };

  let ipHash: string;
  try {
    ipHash = hashIp(opts.ip);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const hit = await sb.rpc("selfie_search_hit", { p_ip_hash: ipHash });
  if (hit.error) return { ok: false, reason: "unavailable" };
  if (hit.data !== true) return { ok: false, reason: "rate_limited" };

  let albumId: string | null = null;
  if (opts.albumSlug) {
    const { data, error } = await sb.from("photo_albums").select("id").eq("slug", opts.albumSlug).maybeSingle();
    if (error) return { ok: false, reason: "unavailable" };
    if (!data) return { ok: false, reason: "album" };
    albumId = (data as { id: string }).id;
  }

  let faces;
  try {
    faces = await analysePhoto(input);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/face model could not be loaded/.test(msg)) {
      console.error("[selfie] face model unavailable");
      return { ok: false, reason: "unavailable" };
    }
    // the message of a decode error may quote the input: it is not logged
    return { ok: false, reason: "bad_image" };
  }
  const picked = pickSelfieFace(faces);
  if (!picked.ok) return { ok: false, reason: picked.reason === "none" ? "no_face" : "many_faces" };
  const selfie = picked.face.embedding;

  let rows: FaceRow[];
  try {
    rows = await allRows<FaceRow, unknown>((a, b) => sb.rpc("selfie_search_faces", { p_album_id: albumId }).range(a, b));
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const stored: StoredFace[] = [];
  for (const r of rows) {
    const e = embeddingFromDb(r.embedding);
    if (e) stored.push({ albumId: r.album_id, photoId: r.photo_id, e });
  }
  const groups = groupByAlbum(matchSelfie(selfie, stored));
  if (!groups.length) return { ok: true, albums: [] };

  const [albumsRes, photos] = await Promise.all([
    sb.rpc("selfie_search_albums", { p_ids: groups.map((g) => g.albumId) }),
    (async () => {
      const ids = groups.flatMap((g) => g.photos.map((p) => p.photoId));
      const out = new Map<string, PhotoRow>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await sb.from("album_photos").select("id, width, height").in("id", ids.slice(i, i + 200));
        if (error) throw error;
        for (const p of (data ?? []) as PhotoRow[]) out.set(p.id, p);
      }
      return out;
    })().catch(() => null),
  ]);
  if (albumsRes.error || !photos) return { ok: false, reason: "unavailable" };
  const albums = new Map(((albumsRes.data ?? []) as AlbumRow[]).map((a) => [a.id, a]));

  return {
    ok: true,
    albums: groups
      .filter((g) => albums.has(g.albumId))
      .map((g) => {
        const a = albums.get(g.albumId)!;
        return {
          id: a.id,
          slug: a.slug,
          title: a.title,
          date: a.event_date ?? a.published_at?.slice(0, 10) ?? null,
          photos: g.photos.map((p) => ({ id: p.photoId, width: photos.get(p.photoId)?.width ?? null, height: photos.get(p.photoId)?.height ?? null })),
        };
      }),
  };
}
