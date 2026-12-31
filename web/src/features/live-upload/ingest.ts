import "server-only";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { albumStore } from "@/lib/album-storage";
import { albumWriteProvider } from "@/lib/album-storage/s3";
import { ALBUM_IMAGE_MAX_BYTES, albumObjectPath } from "@/features/albums-admin/rules";
import { sha256Hex } from "@/features/photo-processing/core";
import { exifTakenAt } from "@/features/albums-admin/exif-date";
import { ORPHAN_MS, checkJpeg, classifyName, isAlbumFolderName, isDuplicate, isStable, safeJoin } from "./rules";
import { addLiveWatermark } from "./watermark";

/**
 * Live-upload ingest (docs/ops/live-upload.md). Runs inside the app (POST /api/jobs/live-ingest, called every few
 * seconds by scripts/live-ingest-watch.mjs), so it uses exactly the storage and processing code of admin uploads:
 *   file → checks → album_photos row (`uploading`) → original to the album store → row `pending` → photo worker
 *   (same claim/variants/checksum path as any upload) → `ready`.
 * Only folders named after an album's live_token are read. Nothing from the inbox is ever used as a storage path or
 * a database value except the sha256 and size computed here. Secrets never appear in logs (only counts and file names).
 */
type SB = SupabaseClient;
type Album = { id: string; live_mode: boolean; archived_at: string | null; deleted_at: string | null };
export type IngestSummary = { added: number; duplicates: number; rejected: number; waiting: number; ms: number; error?: string };

/** Last size seen per file: a file must look the same on two consecutive runs before it is read. */
const seen = new Map<string, number>();
let running = false;

export function inboxDir(): string | null {
  const d = process.env.LIVE_INBOX_DIR?.trim();
  return d ? d : null;
}

export async function runLiveIngest(opts: { budgetMs?: number } = {}): Promise<IngestSummary> {
  const started = Date.now();
  const out: IngestSummary = { added: 0, duplicates: 0, rejected: 0, waiting: 0, ms: 0 };
  const root = inboxDir();
  if (!root) return { ...out, error: "LIVE_INBOX_DIR not set" };
  if (running) return { ...out, error: "busy" };
  running = true;
  try {
    const provider = albumWriteProvider();
    if (provider === "misconfigured") return { ...out, error: "storage misconfigured" };
    const sb = createAdminClient() as unknown as SB;
    const { data: albums, error } = await sb.from("photo_albums").select("id, live_mode, live_token, live_folder, archived_at, deleted_at").not("live_token", "is", null);
    if (error) return { ...out, error: "album lookup failed" };
    // An album's folder is its live_token, or the short name the owner chose (migration 0066): both are read.
    const byToken = new Map<string, Album>();
    for (const a of albums ?? []) {
      byToken.set(String(a.live_token), a as Album);
      if (a.live_folder) byToken.set(String(a.live_folder), a as Album);
    }

    // Each live album gets its folder(s), so the camera never has to create one.
    for (const [token, a] of byToken) {
      const dir = safeJoin(root, token);
      if (dir && a.live_mode && !a.deleted_at && !a.archived_at) await fs.mkdir(dir, { recursive: true, mode: 0o770 }).catch(() => undefined);
    }

    const budget = opts.budgetMs ?? 40_000;
    const now = Date.now();
    for (const ent of await fs.readdir(root, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
      const dir = safeJoin(root, ent.name);
      if (!dir) continue;
      const album = isAlbumFolderName(ent.name) ? byToken.get(ent.name) : undefined;
      const open = !!album && !album.deleted_at && !album.archived_at;
      for (const f of await fs.readdir(dir, { withFileTypes: true })) {
        const file = safeJoin(root, ent.name, f.name);
        if (!file) continue;
        const st = await fs.lstat(file).catch(() => null);
        if (!st) continue;
        const stat = { size: st.size, mtimeMs: st.mtimeMs, isFile: st.isFile(), isSymlink: st.isSymbolicLink() };
        // Unknown/closed folder, unsupported name, link or sub-folder: never read; removed once it is old.
        if (!open || classifyName(f.name) !== "jpeg" || !stat.isFile || stat.isSymlink) {
          if (now - stat.mtimeMs > ORPHAN_MS && !st.isDirectory()) await fs.unlink(file).catch(() => undefined);
          continue;
        }
        if (!isStable(stat, now, seen.get(file))) {
          seen.set(file, stat.size);
          out.waiting++;
          continue;
        }
        if (Date.now() - started > budget) {
          out.waiting++;
          continue;
        }
        const r = await ingestFile(sb, album!, file, provider);
        seen.delete(file);
        out[r]++;
      }
    }
    // Forget files that disappeared.
    for (const k of seen.keys()) if (!(await fs.stat(k).catch(() => null))) seen.delete(k);
    return { ...out, ms: Date.now() - started };
  } catch {
    return { ...out, ms: Date.now() - started, error: "ingest error" };
  } finally {
    running = false;
  }
}

async function ingestFile(sb: SB, album: Album, file: string, provider: "s3" | "supabase"): Promise<"added" | "duplicates" | "rejected" | "waiting"> {
  const name = file.split(/[\\/]/).pop() ?? "file";
  const camera = await fs.readFile(file);
  const check = checkJpeg(camera, ALBUM_IMAGE_MAX_BYTES);
  if (!check.ok) {
    if (!check.permanent) return "waiting";
    console.warn(`[live-ingest] rejected ${name}: ${check.reason}`);
    await fs.unlink(file).catch(() => undefined);
    return "rejected";
  }
  // Studio logo before anything is stored (owner request 2027-01-01). The same camera file always gives the same
  // bytes, so the sha256 below still finds a file sent twice. If the logo cannot be added the file stays in the inbox
  // (retried next run, removed after ORPHAN_MS): a live photo is never published without it.
  let buf: Buffer;
  try {
    buf = await addLiveWatermark(camera);
  } catch {
    console.warn(`[live-ingest] logo failed on ${name}; will retry`);
    return "waiting";
  }
  if (buf.length > ALBUM_IMAGE_MAX_BYTES) {
    console.warn(`[live-ingest] rejected ${name}: file too large after logo`);
    await fs.unlink(file).catch(() => undefined);
    return "rejected";
  }
  const sha = sha256Hex(buf);
  const { data: same } = await sb.from("album_photos").select("id, sha256, upload_status, storage_path_original").eq("album_id", album.id).eq("sha256", sha).is("deleted_at", null).limit(1);
  const prev = same?.[0];
  if (prev && isDuplicate(sha, new Set([String(prev.sha256)]))) {
    // An earlier run stored this file but could not hand it to the worker: finish that instead of dropping it.
    if (prev.upload_status === "uploading") {
      if (!(await albumStore(provider, sb).head(prev.storage_path_original))) return "waiting";
      const fix = await sb.from("album_photos").update({ upload_status: "pending", attempts: 0 }).eq("id", prev.id).eq("upload_status", "uploading");
      if (fix.error) return "waiting";
    }
    await fs.unlink(file).catch(() => undefined);
    return "duplicates";
  }
  const { data: last } = await sb.from("album_photos").select("sort_order").eq("album_id", album.id).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const photoId = randomUUID();
  const path = albumObjectPath(album.id, photoId, "jpeg");
  const ins = await sb.from("album_photos").insert({
    id: photoId,
    album_id: album.id,
    storage_path_original: path,
    mime: "image/jpeg",
    bytes: buf.length,
    sha256: sha,
    sort_order: (last?.sort_order ?? 0) + 10,
    upload_status: "uploading",
    storage_provider: provider,
    // Live: guests see it as soon as it is processed. Otherwise the owner reviews it first.
    is_published: album.live_mode,
  });
  if (ins.error) {
    // Same file inserted by a concurrent run (unique album+sha256): it is a duplicate.
    if (ins.error.code === "23505") {
      await fs.unlink(file).catch(() => undefined);
      return "duplicates";
    }
    return "waiting"; // database down: retry next run, the file stays
  }
  try {
    await albumStore(provider, sb).put(path, buf, "image/jpeg");
  } catch {
    await sb.from("album_photos").delete().eq("id", photoId).eq("upload_status", "uploading");
    return "waiting";
  }
  const taken = exifTakenAt(camera.subarray(0, 256 * 1024));
  const upd = await sb
    .from("album_photos")
    .update({ upload_status: "pending", attempts: 0, ...(taken ? { taken_at: taken } : {}) })
    .eq("id", photoId)
    .eq("upload_status", "uploading");
  if (upd.error) return "waiting"; // the row stays `uploading` with its object: the next run finds it by sha256 and finishes it
  await fs.unlink(file).catch(() => undefined);
  console.info(`[live-ingest] added ${name}`);
  return "added";
}

/** For the admin card: photos received since live mode was switched on, and how many are ready. */
export async function liveCounts(sb: SB, albumId: string, since: string | null): Promise<{ received: number; ready: number }> {
  const base = () => {
    let q = sb.from("album_photos").select("id", { count: "exact", head: true }).eq("album_id", albumId).is("deleted_at", null);
    if (since) q = q.gte("created_at", since);
    return q;
  };
  const [all, ready] = await Promise.all([base(), base().eq("upload_status", "ready")]);
  return { received: all.count ?? 0, ready: ready.count ?? 0 };
}
