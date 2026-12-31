/**
 * Backup core, free of Next/server-only imports so it can be unit-tested and driven by
 * operator scripts (`node --experimental-strip-types`). The server action in actions.ts is
 * the only production caller; it performs the owner check BEFORE calling runBackupCore.
 *
 * Type-only imports keep this file loadable with Node type stripping.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Every public table, in a restore-friendly order (parents first). */
export const BACKUP_TABLES = [
  "business_settings", "app_settings", "service_categories", "profiles", "customers", "staff_members",
  "media_assets", "services", "booking_requests", "booking_stage_history", "events", "deliverables",
  "deliverable_revisions", "video_comments", "album_selections", "album_selection_items",
  "album_selection_snapshots", "quotes", "quote_items", "contracts", "contract_versions", "payments",
  "expenses", "event_staff_assignments", "equipment", "equipment_assignments", "equipment_maintenance",
  "support_requests", "support_messages", "reviews", "notifications", "audit_events", "backup_runs",
  // gallery + CMS (0013–0020), same order as scripts/backup-export.mjs (restore runs in replica mode, so the cover-photo
  // cycles are fine)
  "video_categories", "showcase_videos", "showcase_video_categories", "album_categories", "photo_albums", "album_photos",
  "import_items", "brand_assets", "site_sections", "home_drafts", "nav_items", "slug_redirects", "service_links", "process_steps", "site_daily_stats", "site_daily_countries", "site_daily_cities", "option_lists",
  "packages", "package_items", "offers", "offer_items", "announcements",
  // reels + Facebook (0027–0035); the Page token lives in Vault and is never exported
  "reel_videos", "meta_page_connection", "facebook_reel_posts", "facebook_album_posts",
  // people in an album + ZIP download jobs (0050); face vectors are never exported (EXPORT_COLUMNS)
  "album_people", "album_faces", "album_face_scans", "album_download_jobs",
] as const;
/**
 * Tables exported without some columns. Face vectors (album_faces.embedding) are biometric data: they stay in the
 * database only, so «حذف بيانات التعرف» really removes them and no copy lives on in a backup. After a restore the
 * reviewed groups, names and appearances are intact; only the automatic joining of new photos needs the vectors.
 */
export const EXPORT_COLUMNS: Record<string, string> = {
  album_faces: "id, album_id, photo_id, face_index, bx, by, bw, bh, score, size_px, person_id, assigned_by, created_at, updated_at",
};
/** Buckets listed in the storage manifest (paths only, never bytes; S3 objects are added by the caller). */
export const BACKUP_BUCKETS = ["public-media", "private-media", "album-media", "site-media", "reel-media"] as const;
export const BACKUP_BUCKET = "backups"; // owner-only bucket (migration 0008)
const PAGE = 1000;

// Loosely typed on purpose: the core is shared with plain-JS operator scripts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;
type ZipFn = (entries: { name: string; data: Buffer }[]) => Buffer;

export type BackupStatus = "completed" | "partial" | "failed";
export type BackupResult = {
  runId: string;
  status: BackupStatus;
  tableCounts: Record<string, number>;
  objectCounts: Record<string, number>;
  errors: { scope: string; message: string }[];
  location: string;
  tablesTotal: number;
};

/** Stable page order = the primary key. Every table has `id` except these (keys checked against the schema). */
export const ORDER_KEYS: Record<string, readonly string[]> = {
  service_links: ["service_id", "kind", "target_id"],
  showcase_video_categories: ["video_id", "category_id"],
  site_sections: ["key"],
  home_drafts: ["kind", "key"],
  slug_redirects: ["from_path"],
  album_face_scans: ["photo_id"],
  site_daily_stats: ["day", "kind", "path"],
  site_daily_countries: ["day", "country"],
  site_daily_cities: ["day", "country", "city"],
};

async function exportTable(admin: Client, table: string): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = admin.from(table).select(EXPORT_COLUMNS[table] ?? "*");
    for (const k of ORDER_KEYS[table] ?? ["id"]) q = q.order(k);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export type ObjectEntry = { bucket: string; path: string; size: number | null; mimetype: string | null; updated_at: string | null };

export async function listBucket(admin: Client, bucket: string, prefix = "", out: ObjectEntry[] = []): Promise<ObjectEntry[]> {
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    for (const item of data ?? []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        await listBucket(admin, bucket, path, out);
      } else {
        const meta = (item.metadata ?? {}) as { size?: number; mimetype?: string };
        out.push({ bucket, path, size: meta.size ?? null, mimetype: meta.mimetype ?? null, updated_at: item.updated_at ?? null });
      }
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export function statusFor(succeededTables: number, errorCount: number): BackupStatus {
  return errorCount === 0 ? "completed" : succeededTables > 0 ? "partial" : "failed";
}

/**
 * Exports every table (service-role reads, see actions.ts) and the storage manifest, writes the
 * archives with the OWNER's client, and records the run through the owner's client.
 * Status: completed only if every table and the manifest succeeded; partial if at least one
 * table succeeded; failed otherwise. `tables` exists so tests can inject a failing table name;
 * production always uses BACKUP_TABLES.
 */
export async function runBackupCore(opts: {
  owner: Client;
  admin: Client;
  zip: ZipFn;
  tables?: readonly string[];
  /** Album objects moved to S3 (the caller holds the keys): listed too, or the manifest would silently miss them. */
  s3Objects?: AsyncIterable<{ path: string; size: number | null; updated_at: string | null }>;
}): Promise<BackupResult | { error: string }> {
  const { owner: sb, admin, zip } = opts;
  const tables = opts.tables ?? BACKUP_TABLES;
  const { data: run, error: runErr } = await sb.from("backup_runs").insert({ kind: "manual-json", status: "running" }).select("id").single();
  if (runErr || !run) return { error: runErr?.message ?? "no run row" };
  const runId = (run as { id: string }).id;
  const location = `${BACKUP_BUCKET}/${runId}/`;
  const tableCounts: Record<string, number> = {};
  const objectCounts: Record<string, number> = {};
  const errors: { scope: string; message: string }[] = [];

  for (const table of tables) {
    try {
      const rows = await exportTable(admin, table);
      const json = Buffer.from(JSON.stringify({ table, exported_at: new Date().toISOString(), count: rows.length, rows }), "utf8");
      const up = await sb.storage.from(BACKUP_BUCKET).upload(`${runId}/tables/${table}.zip`, zip([{ name: `${table}.json`, data: json }]), {
        contentType: "application/zip",
        upsert: false,
      });
      if (up.error) throw new Error(`upload: ${up.error.message}`);
      tableCounts[table] = rows.length;
    } catch (e) {
      errors.push({ scope: `table:${table}`, message: e instanceof Error ? e.message : String(e) });
    }
  }

  try {
    const manifest: ObjectEntry[] = [];
    for (const b of BACKUP_BUCKETS) {
      const before = manifest.length;
      await listBucket(admin, b, "", manifest);
      objectCounts[b] = manifest.length - before;
    }
    if (opts.s3Objects) {
      let n = 0;
      for await (const o of opts.s3Objects) {
        manifest.push({ bucket: "s3:album-media", path: o.path, size: o.size, mimetype: null, updated_at: o.updated_at });
        n++;
      }
      objectCounts["s3:album-media"] = n;
    }
    const data = Buffer.from(JSON.stringify({ generated_at: new Date().toISOString(), note: "Binary objects are NOT included; this lists what must be copied separately.", objects: manifest }), "utf8");
    const up = await sb.storage.from(BACKUP_BUCKET).upload(`${runId}/storage-manifest.zip`, zip([{ name: "storage-manifest.json", data }]), {
      contentType: "application/zip",
      upsert: false,
    });
    if (up.error) throw new Error(`upload: ${up.error.message}`);
  } catch (e) {
    errors.push({ scope: "storage-manifest", message: e instanceof Error ? e.message : String(e) });
  }

  const succeeded = Object.keys(tableCounts).length;
  const status = statusFor(succeeded, errors.length);
  const fin = await sb
    .from("backup_runs")
    .update({ status, table_counts: tableCounts, object_counts: objectCounts, errors: errors.length ? errors : null, location, finished_at: new Date().toISOString() })
    .eq("id", runId);
  if (fin.error) errors.push({ scope: "run-record", message: fin.error.message });
  return { runId, status, tableCounts, objectCounts, errors, location, tablesTotal: tables.length };
}
