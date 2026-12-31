/**
 * Matching a visitor's selfie against the stored faces of published albums (pure, no I/O).
 *
 * Vectors are unit-length SFace vectors (face-grouping/model.ts), so cosine similarity is a dot product. The bar is
 * the one face grouping uses to link two faces of the same album (LINK_MIN): a selfie is compared with single faces,
 * never with group averages, so a lower bar would bring strangers who look alike. Missing a photo is preferred over
 * showing a stranger.
 */
import { LINK_MIN } from "@/features/face-grouping/cluster";
import { dot } from "@/features/face-grouping/geometry";

/** A stored face must resemble the selfie at least this much. */
export const SELFIE_MIN = LINK_MIN;
/** At most this many photos are returned per search. */
export const SELFIE_MAX_RESULTS = 400;
/** A face smaller than this share of the largest face in the selfie is someone in the background and is ignored. */
export const SELFIE_BACKGROUND_SHARE = 0.4;

export type StoredFace = { albumId: string; photoId: string; e: Float32Array };
export type PhotoMatch = { albumId: string; photoId: string; score: number };
export type AlbumMatches = { albumId: string; best: number; photos: PhotoMatch[] };

/**
 * The face the selfie is about. Exactly one face is required; faces far smaller than the largest one (people in the
 * background) are not counted.
 */
export function pickSelfieFace<F extends { px: number }>(faces: F[]): { ok: true; face: F } | { ok: false; reason: "none" | "many" } {
  if (!faces.length) return { ok: false, reason: "none" };
  const largest = Math.max(...faces.map((f) => f.px));
  const main = faces.filter((f) => f.px >= largest * SELFIE_BACKGROUND_SHARE);
  if (main.length !== 1) return { ok: false, reason: "many" };
  return { ok: true, face: main[0] };
}

/** Every photo with a face at or above SELFIE_MIN, best first (ties: album, then photo id), one entry per photo. */
export function matchSelfie(selfie: Float32Array, faces: Iterable<StoredFace>, min = SELFIE_MIN, limit = SELFIE_MAX_RESULTS): PhotoMatch[] {
  const best = new Map<string, PhotoMatch>();
  for (const f of faces) {
    if (f.e.length !== selfie.length) continue;
    const s = dot(selfie, f.e);
    if (!(s >= min)) continue;
    const prev = best.get(f.photoId);
    if (!prev || s > prev.score) best.set(f.photoId, { albumId: f.albumId, photoId: f.photoId, score: s });
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score || (a.albumId < b.albumId ? -1 : a.albumId > b.albumId ? 1 : 0) || (a.photoId < b.photoId ? -1 : 1))
    .slice(0, Math.max(0, limit));
}

/** Matches grouped by album; albums ordered by their best match, photos inside an album best first. */
export function groupByAlbum(matches: PhotoMatch[]): AlbumMatches[] {
  const out = new Map<string, AlbumMatches>();
  for (const m of matches) {
    const g = out.get(m.albumId);
    if (g) g.photos.push(m);
    else out.set(m.albumId, { albumId: m.albumId, best: m.score, photos: [m] });
  }
  return [...out.values()].sort((a, b) => b.best - a.best || (a.albumId < b.albumId ? -1 : 1));
}

/** JPEG, PNG or WebP by their first bytes (the declared type is not trusted). */
export function imageKind(buf: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "png";
  if (buf.length >= 12 && String.fromCharCode(...buf.subarray(0, 4)) === "RIFF" && String.fromCharCode(...buf.subarray(8, 12)) === "WEBP") return "webp";
  return null;
}
