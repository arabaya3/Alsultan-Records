import path from "node:path";

/**
 * Pure rules of the live-upload inbox (no I/O, unit tested). The inbox is a folder shared with the SFTP container:
 *   <LIVE_INBOX_DIR>/<live_token>/<camera file name>.JPG
 * Everything in it was written by a camera (or by anyone holding the SFTP password), so every name is untrusted.
 */

/** Album folder = the album's live_token (migration 0060). */
export const LIVE_TOKEN_RE = /^[0-9a-f]{32}$/;
/** Short folder name the owner may choose instead (migration 0066), e.g. "wedding". Latin letters, digits and "-",
 *  2–31 characters: never 32 long, so it can never be mistaken for a live_token. */
export const LIVE_FOLDER_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;

/** Owner input → short folder name, or null when it is not a valid one. Empty input means "no short name". */
export function normalizeLiveFolder(input: string): string | null {
  const v = input.trim().toLowerCase();
  return LIVE_FOLDER_RE.test(v) ? v : null;
}

/** Folder names the ingest accepts as an album folder. */
export function isAlbumFolderName(name: string): boolean {
  return LIVE_TOKEN_RE.test(name) || LIVE_FOLDER_RE.test(name);
}

/** Logo width as a share of the photo's shorter side, and the gap to the top and right edges (studio album look). */
export const WATERMARK_SCALE = 0.13;
export const WATERMARK_MARGIN = 0.012;

/** Where the logo goes on an upright photo: top-right, sized from the shorter side, aspect ratio kept. */
export function watermarkBox(width: number, height: number, logoWidth: number, logoHeight: number): { width: number; height: number; left: number; top: number } {
  const short = Math.min(width, height);
  const w = Math.max(1, Math.min(width, Math.round(short * WATERMARK_SCALE)));
  const h = Math.max(1, Math.min(height, Math.round((w * logoHeight) / logoWidth)));
  const margin = Math.round(short * WATERMARK_MARGIN);
  return { width: w, height: h, left: Math.max(0, width - w - margin), top: Math.min(margin, Math.max(0, height - h)) };
}
/** Camera file names (Canon: IMG_1234.JPG, _MG_1234.JPG, or a custom prefix). No dot first, no separators. */
const FILE_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,119}$/;
/** Names an upload in progress may use (lftp/WinSCP/FileZilla and some cameras write here and rename at the end). */
const PARTIAL_RE = /\.(part|filepart|partial|tmp|temp|crdownload)$/i;
/** A file counts as finished once its size and mtime have not changed for this long. A transfer that pauses longer
 *  is still never read half-written: checkJpeg needs the end-of-image marker, which only the last bytes carry. */
export const STABLE_MS = 3_000;
/** Files left in an unknown or closed folder longer than this are removed (the disk must not fill up). */
export const ORPHAN_MS = 24 * 3600_000;

export type EntryVerdict = "jpeg" | "partial" | "ignore";

/** What to do with a directory entry of an album folder. Only plain JPEG names are processed. */
export function classifyName(name: string): EntryVerdict {
  if (PARTIAL_RE.test(name)) return "partial";
  if (!FILE_RE.test(name) || name.includes("..")) return "ignore";
  const ext = name.split(".").pop()?.toLowerCase();
  return ext === "jpg" || ext === "jpeg" ? "jpeg" : "ignore";
}

/** `root/…segments` only if it stays inside `root` (no `..`, no absolute segment, no separator in a segment). */
export function safeJoin(root: string, ...segments: string[]): string | null {
  if (segments.some((s) => !s || s === "." || s === ".." || /[\\/\0]/.test(s) || path.isAbsolute(s))) return null;
  const base = path.resolve(root);
  const full = path.resolve(base, ...segments);
  const rel = path.relative(base, full);
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? full : null;
}

export type FileStat = { size: number; mtimeMs: number; isFile: boolean; isSymlink: boolean };

/** Ready to read: a regular file (never a link), not empty, untouched for STABLE_MS, and the same size as last seen. */
export function isStable(st: FileStat, now: number, lastSeenSize?: number): boolean {
  if (!st.isFile || st.isSymlink || st.size <= 0) return false;
  if (now - st.mtimeMs < STABLE_MS) return false;
  return lastSeenSize === undefined || lastSeenSize === st.size;
}

export type JpegCheck = { ok: true } | { ok: false; reason: string; permanent: boolean };

/** Content check on the whole file: JPEG magic at the start, end-of-image marker at the end (a cut transfer has none),
 *  size within limits. Pixel limits are enforced by the decoder (ALBUM_MAX_PIXELS) during processing. */
export function checkJpeg(buf: Uint8Array, maxBytes: number): JpegCheck {
  if (buf.length < 64) return { ok: false, reason: "file too small", permanent: true };
  if (buf.length > maxBytes) return { ok: false, reason: "file too large", permanent: true };
  if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) return { ok: false, reason: "not a JPEG", permanent: true };
  // EOI may be followed by a few padding bytes on some cameras: look in the last 32 bytes.
  const tail = buf.subarray(Math.max(0, buf.length - 32));
  for (let i = tail.length - 2; i >= 0; i--) if (tail[i] === 0xff && tail[i + 1] === 0xd9) return { ok: true };
  return { ok: false, reason: "incomplete JPEG (still uploading?)", permanent: false };
}

/** Within one album, a sha256 already stored (or already handled in this run) is a duplicate: the file is dropped. */
export function isDuplicate(sha: string, known: ReadonlySet<string>): boolean {
  return known.has(sha.toLowerCase());
}

/** Where the QR code points: the public album page with the selfie panel opened (feature/selfie-search). */
export function liveQrUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, "")}/work/albums/${encodeURIComponent(slug)}?selfie=1`;
}

/** Public album order: as arranged by the admin, or newest first while the album is live. */
export function liveOrder<T extends { sort_order: number | null; id: string }>(rows: T[], live: boolean): T[] {
  if (!live) return rows;
  return [...rows].sort((a, b) => (b.sort_order ?? 0) - (a.sort_order ?? 0) || (a.id < b.id ? 1 : -1));
}
