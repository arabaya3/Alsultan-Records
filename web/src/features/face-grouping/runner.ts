import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { albumStore } from "@/lib/album-storage";
import { allRows } from "@/lib/supabase/all-rows";
import { TAGS } from "@/lib/cache-tags";
import { FACE_MODEL, embeddingFromDb, embeddingToBase64 } from "./geometry";
import { groupFaces, pickCover, type CoverFace, type FreeFace, type KnownPerson } from "./cluster";
import { analysePhoto } from "./model";

/**
 * Face analysis worker (migration 0050). Same shape as the photo worker (photo-processing/runner.ts):
 *   claim_face_scans(p_limit)   → hands out photos of albums whose grouping is on (SKIP LOCKED, attempts + 1);
 *   complete_face_scan(...)     → done (+ the photo's faces, replacing any earlier ones) or failed (+ reason);
 *   apply_face_clusters(...)    → when an album has no scan waiting, its free faces are grouped (cluster.ts).
 * Run by POST /api/jobs/process-faces (pg_cron every minute while work waits) and, for immediate feedback, by the
 * admin's «ابدأ التحليل / أعد المحاولة». It reads the DISPLAY copy (≤ 1600 px WebP), never the original, takes no
 * ids or paths from a request, and never blocks an upload or a publish: those do not wait for it.
 *
 * Limits: one photo at a time per server instance (2 CPU threads), FACE_BATCH photos and FACE_BUDGET_MS per run
 * (a 60 s function); other instances work in parallel safely.
 */
export const FACE_BATCH = 60;
export const FACE_BUDGET_MS = 40_000;

type Untyped = SupabaseClient;
type Claimed = { photo_id: string; album_id: string; provider: string | null; path: string | null };
export type FaceRunSummary = { claimed: number; done: number; failed: number; grouped: number; ms: number };

/** Content problems that a retry cannot fix: parked at once (the admin can still retry by hand). */
const PERMANENT = /could not be decoded|unsupported image|corrupt|pixel limit|display copy not found|unexpected pixel format/i;

function publicAlbumsChanged() {
  try {
    revalidateTag(TAGS.albums, "max");
  } catch {
    /* outside a request scope (scripts, tests) */
  }
}

async function scanOne(sb: Untyped, job: Claimed): Promise<boolean> {
  try {
    const p = job.path;
    if (!p || p.includes("..") || p.startsWith("/")) throw new Error("display copy not found");
    const input = await albumStore(job.provider, sb).download(p);
    if (!input?.length) throw new Error("display copy not found");
    let faces;
    try {
      faces = await analysePhoto(input);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/face model could not be loaded/.test(msg)) throw e;
      if (/Input (buffer|file)|unsupported image format|premature end|Vips|vips_|corrupt/i.test(msg)) throw new Error("image could not be decoded");
      throw e;
    }
    const { error } = await sb.rpc("complete_face_scan", {
      p_photo_id: job.photo_id,
      p_ok: true,
      p_error: null,
      p_model: FACE_MODEL,
      p_faces: faces.map((f, i) => ({ i, x: f.x, y: f.y, w: f.w, h: f.h, s: f.score, px: f.px, e: embeddingToBase64(f.embedding) })),
    });
    if (error) throw new Error(`complete_face_scan: ${error.message}`);
    return true;
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 380);
    try {
      await sb.rpc("complete_face_scan", { p_photo_id: job.photo_id, p_ok: false, p_error: msg, p_model: FACE_MODEL, p_faces: null });
      if (PERMANENT.test(msg)) await sb.from("album_face_scans").update({ attempts: 3 }).eq("photo_id", job.photo_id).eq("status", "failed");
    } catch {
      /* the row stays `processing` and is taken over after 10 minutes */
    }
    return false;
  }
}

type FaceRow = { id: string; photo_id: string; person_id: string | null; assigned_by: string; embedding: unknown };

/**
 * Groups the free faces of one album. Faces already in a person stay there; faces the studio decided on
 * (assigned_by = 'admin') are never moved; a face whose vector was deleted cannot be matched and is left alone.
 * Safe to repeat: the database only accepts faces that are still free (apply_face_clusters).
 */
export async function groupAlbumFaces(sb: Untyped, albumId: string): Promise<{ assigned: number; created: number }> {
  const rows = await allRows<FaceRow, unknown>((a, b) =>
    sb.from("album_faces").select("id, photo_id, person_id, assigned_by, embedding").eq("album_id", albumId).not("embedding", "is", null).order("id").range(a, b),
  );
  const free: FreeFace[] = [];
  const known = new Map<string, KnownPerson>();
  for (const r of rows) {
    const e = embeddingFromDb(r.embedding);
    if (!e) continue;
    if (r.person_id) {
      const p = known.get(r.person_id) ?? { id: r.person_id, faces: [] };
      p.faces.push({ photoId: r.photo_id, e });
      known.set(r.person_id, p);
    } else if (r.assigned_by === "auto") free.push({ id: r.id, photoId: r.photo_id, e });
  }
  if (!free.length) return { assigned: 0, created: 0 };
  const g = groupFaces(free, [...known.values()]);
  if (!g.assign.length && !g.groups.length) return { assigned: 0, created: 0 };
  const { data, error } = await sb.rpc("apply_face_clusters", { p_album_id: albumId, p_assign: g.assign, p_groups: g.groups });
  if (error) throw new Error(`apply_face_clusters: ${error.message}`);
  return { assigned: g.assign.length, created: Number(data ?? 0) };
}

type CoverRow = { id: string; person_id: string; size_px: number; embedding: unknown };

/**
 * Gives every person of the album that has no cover yet its clearest face (pickCover). A cover the studio chose, or
 * one set by an earlier run, is never replaced: the update only touches rows whose cover is still empty.
 * Returns how many covers were set. A failure here is not a grouping failure: the page falls back to the largest face.
 */
export async function chooseCovers(sb: Untyped, albumId: string): Promise<number> {
  const { data: people, error } = await sb.from("album_people").select("id").eq("album_id", albumId).is("cover_face_id", null);
  if (error) throw new Error(`covers: ${error.message}`);
  const open = new Set((people ?? []).map((p: { id: string }) => p.id));
  if (!open.size) return 0;
  const rows = await allRows<CoverRow, unknown>((a, b) =>
    sb.from("album_faces").select("id, person_id, size_px, embedding").eq("album_id", albumId).not("person_id", "is", null).not("embedding", "is", null).order("id").range(a, b),
  );
  const byPerson = new Map<string, CoverFace[]>();
  for (const r of rows) {
    if (!open.has(r.person_id)) continue;
    const e = embeddingFromDb(r.embedding);
    if (!e) continue;
    const list = byPerson.get(r.person_id);
    if (list) list.push({ id: r.id, e, px: r.size_px });
    else byPerson.set(r.person_id, [{ id: r.id, e, px: r.size_px }]);
  }
  const picks = [...byPerson].map(([person, faces]) => ({ person, face: pickCover(faces) })).filter((x): x is { person: string; face: string } => !!x.face);
  let n = 0;
  for (let i = 0; i < picks.length; i += 20) {
    const res = await Promise.all(
      picks.slice(i, i + 20).map((x) => sb.from("album_people").update({ cover_face_id: x.face }).eq("id", x.person).eq("album_id", albumId).is("cover_face_id", null)),
    );
    for (const r of res) if (!r.error) n++;
  }
  return n;
}

/** Albums whose queue is empty get grouped (the albums of a run; or one album, when the admin asks to continue). */
export async function groupFinishedAlbums(sb: Untyped, albumIds: string[]): Promise<number> {
  let n = 0;
  for (const id of albumIds) {
    const { count, error } = await sb.from("album_face_scans").select("photo_id", { count: "exact", head: true }).eq("album_id", id).in("status", ["pending", "processing"]);
    if (error || count) continue;
    try {
      const r = await groupAlbumFaces(sb, id);
      n += r.assigned + r.created;
      try {
        n += await chooseCovers(sb, id);
      } catch (e) {
        console.error("[faces] covers not set (the largest face is shown meanwhile):", e instanceof Error ? e.message : e);
      }
    } catch (e) {
      console.error("[faces] grouping failed (retried on the next run that touches the album, or by «أعد المحاولة»):", e instanceof Error ? e.message : e);
    }
  }
  return n;
}

let running: Promise<FaceRunSummary> | null = null;

/** Claims and analyses up to `limit` photos, one at a time. Concurrent calls in one instance share the run. */
export async function runFaceJobs(opts: { limit?: number; budgetMs?: number } = {}): Promise<FaceRunSummary> {
  if (running) return running;
  running = runOnce(opts);
  try {
    return await running;
  } finally {
    running = null;
  }
}

async function runOnce(opts: { limit?: number; budgetMs?: number }): Promise<FaceRunSummary> {
  const started = Date.now();
  const limit = Math.max(1, Math.min(opts.limit ?? FACE_BATCH, 500));
  const budget = opts.budgetMs ?? FACE_BUDGET_MS;
  const sb = createAdminClient() as unknown as Untyped;
  const albums = new Set<string>();
  let claimed = 0, done = 0;
  while (claimed < limit && Date.now() - started < budget) {
    // small claims: an interrupted run leaves few rows in `processing`
    const { data, error } = await sb.rpc("claim_face_scans", { p_limit: Math.min(4, limit - claimed) });
    if (error) throw new Error(`claim_face_scans: ${error.message}`);
    const jobs = (data ?? []) as Claimed[];
    if (!jobs.length) break;
    for (const job of jobs) {
      claimed++;
      albums.add(job.album_id);
      if (await scanOne(sb, job)) done++;
    }
  }
  const grouped = await groupFinishedAlbums(sb, [...albums]);
  // new appearances of a published person change what visitors see
  if (grouped) publicAlbumsChanged();
  return { claimed, done, failed: claimed - done, grouped, ms: Date.now() - started };
}
