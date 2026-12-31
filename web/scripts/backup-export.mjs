#!/usr/bin/env node
/**
 * Independent, resumable export of everything the site needs, to a LOCAL folder the owner controls.
 *   node scripts/backup-export.mjs --target staging|local --out <dir> [--tables-only] [--concurrency 4]
 *
 * Writes into <dir>:
 *   data/<table>.json        every public content/business table, paginated (1000 rows/request), streamed to disk
 *   auth/users.json          auth users via the Admin API (ids, emails, metadata — NOT password hashes)
 *   storage/<bucket>/<path>  ALL objects of ALL buckets — album-media originals + variants, site-media, private
 *                            media, backups — streamed to disk while hashing (never held in memory as a whole)
 *   storage/s3/<key>         every object of the external S3 store (S3_* in the env file): album photos and reel
 *                            files whose row says storage_provider = 's3' live only there
 *   promo-files.json         list (+ sha256) of the self-hosted promo files shipped in web/public/promo
 *   manifest.json            counts, bytes, sha256 per file, status complete|partial, error list
 *
 * Resumable: re-running with the same --out re-downloads only objects that are missing locally, whose local
 * sha256 no longer matches the previous manifest, or whose remote size/etag changed. Tables are re-exported
 * every run (small). Interrupted runs leave manifest status "partial"; just run again.
 *
 * Needs the SECRET key of the source project (web/.env.staging.app.local or .env.local): run it on the
 * owner's machine only. Read-only against the source. Never prints secrets.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { PROD_REF, PROD_HOST } from "./lib/prod-ref.mjs";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const target = opt("--target");
const OUT = opt("--out") && path.resolve(opt("--out"));
const CONC = Math.max(1, Math.min(8, Number(opt("--concurrency") ?? 4)));
const TABLES_ONLY = argv.includes("--tables-only");
if (!["local", "staging"].includes(target) || !OUT) { console.error("usage: backup-export.mjs --target staging|local --out <dir>"); process.exit(2); }

/** FK-friendly order (parents first). Restore runs in replica mode, so cycles (cover photo ids) are fine. */
export const EXPORT_TABLES = [
  "business_settings", "app_settings", "service_categories", "profiles", "customers", "staff_members",
  "media_assets", "services", "booking_requests", "booking_stage_history", "events", "deliverables",
  "deliverable_revisions", "video_comments", "album_selections", "album_selection_items",
  "album_selection_snapshots", "quotes", "quote_items", "contracts", "contract_versions", "payments",
  "expenses", "event_staff_assignments", "equipment", "equipment_assignments", "equipment_maintenance",
  "support_requests", "support_messages", "reviews", "notifications", "audit_events", "backup_runs",
  // gallery + CMS (0013–0018)
  "video_categories", "showcase_videos", "showcase_video_categories", "album_categories", "photo_albums", "album_photos",
  "import_items", "brand_assets", "site_sections", "home_drafts", "nav_items", "slug_redirects", "service_links", "process_steps", "site_daily_stats", "site_daily_countries", "site_daily_cities", "option_lists",
  "packages", "package_items", "offers", "offer_items", "announcements",
  // reels + Facebook (0027–0035); the Page token lives in Vault and is never exported
  "reel_videos", "meta_page_connection", "facebook_reel_posts", "facebook_album_posts",
  // people in an album + ZIP download jobs (0050)
  "album_people", "album_faces", "album_face_scans", "album_download_jobs",
];
/** Same rule as src/features/backups/core.ts: face vectors (biometric data) are never copied into a backup. */
const EXPORT_COLUMNS = {
  album_faces: "id, album_id, photo_id, face_index, bx, by, bw, bh, score, size_px, person_id, assigned_by, created_at, updated_at",
};

const parse = (p) => Object.fromEntries(fs.readFileSync(p, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
const env = parse(path.resolve(WEB, target === "local" ? ".env.local" : ".env.staging.app.local"));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
const host = new URL(URL_).hostname;
if (target === "local" && !["127.0.0.1", "localhost"].includes(host)) throw new Error("local target must be the local stack");
if (target === "staging" && host !== PROD_HOST) throw new Error(`staging target must be the production project ${PROD_REF}`);
const KEY = env.SUPABASE_SECRET_KEY;
const sb = createClient(URL_, KEY, { auth: { persistSession: false } });

const started = Date.now();
const errors = [];
const prevManifest = (() => { try { return JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8")); } catch { return null; } })();
const prevFiles = new Map((prevManifest?.files ?? []).map((f) => [f.path, f]));
const files = [];
const rel = (p) => path.relative(OUT, p).split(path.sep).join("/");
fs.mkdirSync(OUT, { recursive: true });

async function sha256File(p) {
  const h = createHash("sha256");
  await pipeline(fs.createReadStream(p), h);
  return h.digest("hex");
}

function writeManifest(status) {
  const by = (pref) => files.filter((f) => f.path.startsWith(pref));
  const sum = (arr) => arr.reduce((n, f) => n + f.bytes, 0);
  const buckets = {};
  for (const f of by("storage/")) {
    const b = f.path.split("/")[1];
    buckets[b] ??= { objects: 0, bytes: 0 };
    buckets[b].objects++;
    buckets[b].bytes += f.bytes;
  }
  const manifest = {
    format: "sultan-records-export/1",
    created_at: new Date(started).toISOString(),
    finished_at: new Date().toISOString(),
    duration_ms: Date.now() - started,
    source: { target, supabase_host: host },
    status,
    tables,
    storage: buckets,
    totals: { files: files.length, bytes: sum(files), storage_objects: by("storage/").length, storage_bytes: sum(by("storage/")) },
    errors,
    files,
  };
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  return manifest;
}

// ------------------------------------------------------------------ tables
const tables = {};
fs.mkdirSync(path.join(OUT, "data"), { recursive: true });
for (const t of EXPORT_TABLES) {
  const file = path.join(OUT, "data", `${t}.json`);
  const tmp = `${file}.part`;
  const ws = fs.createWriteStream(tmp);
  let rows = 0;
  let orderCol = t === "album_face_scans" ? "photo_id" : "id"; // its primary key (one row per photo, can pass 1000 rows)
  try {
    ws.write("[");
    for (let from = 0; ; from += 1000) {
      let q = sb.from(t).select(EXPORT_COLUMNS[t] ?? "*");
      // site_daily_stats has a composite key (day, kind, path): page by all three so no row is skipped or repeated.
      q = t === "site_daily_stats" ? q.order("day").order("kind").order("path") : t === "site_daily_countries" ? q.order("day").order("country") : t === "site_daily_cities" ? q.order("day").order("country").order("city") : q.order(orderCol);
      let r = await q.range(from, from + 999);
      if (r.error && orderCol && from === 0 && /column|order/i.test(r.error.message)) { orderCol = null; r = await sb.from(t).select(EXPORT_COLUMNS[t] ?? "*").range(from, from + 999); }
      if (r.error) throw new Error(r.error.message);
      for (const row of r.data) ws.write((rows++ ? ",\n" : "\n") + JSON.stringify(row));
      if (r.data.length < 1000) break;
      if (!orderCol) throw new Error("table larger than 1000 rows without an id column");
    }
    ws.write("\n]\n");
    await new Promise((res, rej) => ws.end((e) => (e ? rej(e) : res())));
    fs.renameSync(tmp, file);
    const st = fs.statSync(file);
    const sha = await sha256File(file);
    tables[t] = { rows, bytes: st.size, sha256: sha };
    files.push({ path: rel(file), bytes: st.size, sha256: sha });
  } catch (e) {
    ws.destroy();
    fs.rmSync(tmp, { force: true });
    const msg = String(e.message ?? e);
    if (/does not exist|schema cache|Could not find/i.test(msg)) tables[t] = { skipped: "table not present in source" };
    else { tables[t] = { error: msg }; errors.push({ what: `table ${t}`, error: msg }); }
  }
}
console.log(`tables: ${Object.values(tables).filter((x) => x.rows !== undefined).length} exported, ${Object.values(tables).reduce((n, x) => n + (x.rows ?? 0), 0)} rows`);

// auth users (no password hashes are available through the API)
try {
  const users = [];
  for (let page = 1; ; page++) {
    const r = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (r.error) throw r.error;
    users.push(...r.data.users.map((u) => ({ id: u.id, email: u.email, phone: u.phone, created_at: u.created_at, app_metadata: u.app_metadata, user_metadata: u.user_metadata })));
    if (r.data.users.length < 1000) break;
  }
  const file = path.join(OUT, "auth", "users.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(users, null, 1) + "\n");
  files.push({ path: rel(file), bytes: fs.statSync(file).size, sha256: await sha256File(file) });
  tables["auth.users"] = { rows: users.length, note: "ids/emails/metadata only — passwords and MFA secrets are not exportable via the API" };
} catch (e) { errors.push({ what: "auth users", error: String(e.message ?? e) }); }

// promo files shipped with the site (in git; listed for completeness)
{
  const dir = path.join(WEB, "public", "promo");
  const list = [];
  if (fs.existsSync(dir)) for (const n of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isFile()) list.push({ path: `public/promo/${n}`, bytes: fs.statSync(p).size, sha256: await sha256File(p) });
  }
  fs.writeFileSync(path.join(OUT, "promo-files.json"), JSON.stringify({ note: "self-hosted promo files are in the git repo (web/public/promo); hashes for verification", files: list }, null, 1) + "\n");
}
writeManifest("partial");

// ------------------------------------------------------------------ storage
let downloaded = 0, skipped = 0;
if (!TABLES_ONLY) {
  const { data: buckets, error } = await sb.storage.listBuckets();
  if (error) errors.push({ what: "list buckets", error: error.message });
  const objects = [];
  async function walk(bucket, prefix) {
    for (let offset = 0; ; offset += 1000) {
      const r = await sb.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (r.error) { errors.push({ what: `list ${bucket}/${prefix}`, error: r.error.message }); return; }
      for (const o of r.data) {
        const key = prefix ? `${prefix}/${o.name}` : o.name;
        if (o.id === null || !o.metadata) await walk(bucket, key); // folder
        else objects.push({ bucket, key, size: o.metadata.size ?? null, etag: o.metadata.eTag ?? null, mimetype: o.metadata.mimetype ?? null });
      }
      if (r.data.length < 1000) return;
    }
  }
  for (const b of buckets ?? []) await walk(b.name, "");
  fs.writeFileSync(path.join(OUT, "buckets.json"), JSON.stringify((buckets ?? []).map((b) => ({ id: b.id, name: b.name, public: b.public, file_size_limit: b.file_size_limit, allowed_mime_types: b.allowed_mime_types })), null, 1) + "\n");
  console.log(`storage: ${objects.length} objects in ${(buckets ?? []).length} buckets`);

  const queue = [...objects];
  let lastSave = Date.now();
  async function worker() {
    for (let o = queue.shift(); o; o = queue.shift()) {
      const local = path.join(OUT, "storage", o.bucket, ...o.key.split("/"));
      const relp = rel(local);
      const prev = prevFiles.get(relp);
      try {
        if (prev && fs.existsSync(local) && prev.bytes === o.size && (prev.etag ?? null) === o.etag && fs.statSync(local).size === o.size && (await sha256File(local)) === prev.sha256) {
          files.push(prev);
          skipped++;
          continue;
        }
        fs.mkdirSync(path.dirname(local), { recursive: true });
        const res = await fetch(`${URL_}/storage/v1/object/${encodeURIComponent(o.bucket)}/${o.key.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
        if (!res.ok || !res.body) { await res.body?.cancel(); throw new Error(`HTTP ${res.status}`); }
        const h = createHash("sha256");
        let bytes = 0;
        const tap = new Transform({ transform(chunk, _e, cb) { h.update(chunk); bytes += chunk.length; cb(null, chunk); } });
        const tmp = `${local}.part`;
        await pipeline(Readable.fromWeb(res.body), tap, fs.createWriteStream(tmp));
        fs.renameSync(tmp, local);
        files.push({ path: relp, bytes, sha256: h.digest("hex"), etag: o.etag, content_type: o.mimetype ?? res.headers.get("content-type") });
        downloaded++;
      } catch (e) {
        errors.push({ what: `object ${o.bucket}/${o.key}`, error: String(e.message ?? e) });
      }
      if (Date.now() - lastSave > 15000) { lastSave = Date.now(); writeManifest("partial"); console.log(`  … ${downloaded + skipped}/${objects.length}`); }
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
}

// ------------------------------------------------------------------ S3 (album photos and reel files on the external store)
// Rows with storage_provider = 's3' have their bytes ONLY there (docs/hetzner-storage.md), so they must be copied too:
// every object of S3_BUCKET → storage/s3/<key>, with the same skip-unchanged rule (size + ETag + local sha256).
// Rows on S3 but no S3_* in the env file → error (manifest "partial"), never a silent "complete".
let s3Downloaded = 0, s3Skipped = 0;
if (!TABLES_ONLY) {
  const onS3 = async (table) => (await sb.from(table).select("id", { count: "exact", head: true }).eq("storage_provider", "s3")).count ?? 0;
  const needed = (await onS3("album_photos")) + (await onS3("reel_videos"));
  const S3 = env.S3_ENDPOINT && env.S3_REGION && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY ? env : null;
  if (!S3) {
    if (needed) errors.push({ what: "s3", error: `${needed} rows are stored on S3 but S3_* is not set in the env file: their files were not copied` });
  } else {
    const { S3Client, ListObjectsV2Command, GetObjectCommand } = await import("@aws-sdk/client-s3");
    const client = new S3Client({
      endpoint: S3.S3_ENDPOINT, region: S3.S3_REGION, forcePathStyle: S3.S3_FORCE_PATH_STYLE === "1",
      credentials: { accessKeyId: S3.S3_ACCESS_KEY_ID, secretAccessKey: S3.S3_SECRET_ACCESS_KEY },
      requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
    });
    const list = [];
    for (let token; ;) {
      const page = await client.send(new ListObjectsV2Command({ Bucket: S3.S3_BUCKET, ContinuationToken: token }));
      for (const o of page.Contents ?? []) if (o.Key && !o.Key.endsWith("/")) list.push({ key: o.Key, size: o.Size ?? null, etag: o.ETag ?? null });
      if (!page.IsTruncated) break;
      token = page.NextContinuationToken;
    }
    console.log(`s3: ${list.length} objects`);
    const q = [...list];
    async function s3worker() {
      for (let o = q.shift(); o; o = q.shift()) {
        if (o.key.split("/").includes("..")) { errors.push({ what: `s3 ${o.key}`, error: "unsafe key" }); continue; }
        const local = path.join(OUT, "storage", "s3", ...o.key.split("/"));
        const relp = rel(local);
        const prev = prevFiles.get(relp);
        try {
          if (prev && fs.existsSync(local) && prev.bytes === o.size && (prev.etag ?? null) === o.etag && fs.statSync(local).size === o.size && (await sha256File(local)) === prev.sha256) {
            files.push(prev);
            s3Skipped++;
            continue;
          }
          fs.mkdirSync(path.dirname(local), { recursive: true });
          const got = await client.send(new GetObjectCommand({ Bucket: S3.S3_BUCKET, Key: o.key }));
          const h = createHash("sha256");
          let bytes = 0;
          const tap = new Transform({ transform(chunk, _e, cb) { h.update(chunk); bytes += chunk.length; cb(null, chunk); } });
          const tmp = `${local}.part`;
          await pipeline(got.Body, tap, fs.createWriteStream(tmp));
          fs.renameSync(tmp, local);
          files.push({ path: relp, bytes, sha256: h.digest("hex"), etag: o.etag, content_type: got.ContentType ?? null });
          s3Downloaded++;
        } catch (e) {
          errors.push({ what: `s3 ${o.key}`, error: String(e.message ?? e) });
        }
      }
    }
    await Promise.all(Array.from({ length: CONC }, s3worker));
  }
}
files.sort((a, b) => a.path.localeCompare(b.path));
const m = writeManifest(errors.length || TABLES_ONLY ? "partial" : "complete");
console.log(JSON.stringify({ status: m.status, out: OUT, tables: Object.keys(tables).length, storage: m.storage, downloaded, skipped_unchanged: skipped, s3_downloaded: s3Downloaded, s3_skipped_unchanged: s3Skipped, totals: m.totals, errors: errors.length, duration_s: Math.round(m.duration_ms / 1000) }, null, 1));
if (errors.length) { console.log(errors.slice(0, 10)); process.exit(1); }
