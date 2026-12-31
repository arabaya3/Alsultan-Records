"use server";

import { allRowsResult } from "@/lib/supabase/all-rows";
import { randomUUID } from "node:crypto";
import { refresh, updateTag } from "next/cache";
import { expireAgainAfterSettling } from "@/lib/expire-after-settling";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { TAGS } from "@/lib/cache-tags";
import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { dbMessage, fail, FORBIDDEN, isUuid, ok, str, uuid, type ActionResult } from "@/features/admin/result";
import { runPhotoJobs, runPhotoJobsIfIdle } from "@/features/photo-processing/runner";
import { readAlbumForm, altTextSchema, readCategoryForm, albumSlug, type AlbumForm } from "./schema";
import { slugWithSuffix } from "@/lib/slug";
import { groomFirst, leadingOrder } from "./reorder-merge";
import { after } from "next/server";
import { ALBUM_MAX_FILES_PER_BATCH, albumObjectPath, FORMATS, fmtMb, maxBytesFor, SHA256_RE, type FormatId } from "./rules";
import { albumStore, type AlbumProvider } from "@/lib/album-storage";
import { partSizeFor, partsProblem } from "@/lib/album-storage/multipart";
import { albumWriteProvider, s3Head, s3MultipartAbort, s3MultipartComplete, s3MultipartParts, s3SignPut } from "@/lib/album-storage/s3";
import { createAdminClient } from "@/lib/supabase/admin";
import { ALBUM_BUCKET, ALBUM_MAX_PIXELS } from "./rules";
import { CLIENT_VARIANT_MAX_BYTES, validDimensions, variantPaths, type VariantKey } from "./variant-rules";
import { acceptClientVariants } from "./client-variant-accept";

const SLUG_DUP = { "23505": "تعذّر إنشاء معرّف فريد للألبوم. أعد المحاولة." };
const CAT_DUP = { "23505": "هذا المعرّف مستخدم لتصنيف آخر." };
// Generated types may lag the CMS migration (categories, soft delete, queue columns): use an untyped view.
type SB = SupabaseClient;
const db = async () => (await createClient()) as unknown as SB;

/** Public-affecting change: expire the public albums cache and refresh the admin view. */
function published() {
  updateTag(TAGS.albums);
  expireAgainAfterSettling(TAGS.albums);
  refresh();
}

// ------------------------------------------------------------------ categories
export async function createCategory(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const parsed = readCategoryForm(fd);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
  const { error } = await (await db()).from("album_categories").insert(parsed.data);
  if (error) return fail(dbMessage(error, CAT_DUP));
  published();
  return ok("أُضيف التصنيف.");
}

export async function updateCategory(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const parsed = readCategoryForm(fd);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
  const { data, error } = await (await db()).from("album_categories").update(parsed.data).eq("id", id).select("id");
  if (error) return fail(dbMessage(error, CAT_DUP));
  if (!data?.length) return fail("السجل غير موجود.");
  published();
  return ok("حُفظ التصنيف.");
}

/** Albums keep existing; their category_id is cleared by the FK (on delete set null). */
export async function deleteCategory(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const { data, error } = await (await db()).from("album_categories").delete().eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("السجل غير موجود.");
  published();
  return ok("حُذف التصنيف (الألبومات بقيت بلا تصنيف).");
}

// ------------------------------------------------------------------ albums
/** New album (always a draft) with a slug made from its title; retried with a short suffix on a duplicate (23505). */
async function insertAlbum(sb: SB, form: AlbumForm) {
  const base = albumSlug(form.title, form.event_date);
  const run = (slug: string) => sb.from("photo_albums").insert({ ...form, slug, is_published: false }).select("id").single();
  let res = await run(base);
  for (let i = 0; i < 3 && res.error?.code === "23505"; i++) res = await run(slugWithSuffix(base));
  return res;
}

export async function createAlbum(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const parsed = readAlbumForm(fd);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
  const { data, error } = await insertAlbum(await db(), parsed.data);
  if (error || !data) return fail(dbMessage(error, SLUG_DUP));
  redirect(`/admin/albums/${data.id}`);
}

/** «ألبوم جديد → إنشاء ورفع»: same validation/RLS as createAlbum, but returns the id (no redirect) so the browser
 *  can carry the chosen photos to the editor and start uploading. Always a draft (is_published = false). */
export async function createAlbumDraft(fd: FormData): Promise<{ ok: boolean; id?: string; message?: string }> {
  if (!(await guard(ADMIN_ROLES))) return { ok: false, message: FORBIDDEN.message };
  const parsed = readAlbumForm(fd);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "راجع الحقول." };
  const { data, error } = await insertAlbum(await db(), parsed.data);
  if (error || !data) return { ok: false, message: fail(dbMessage(error, SLUG_DUP)).message };
  updateTag(TAGS.albums);
  return { ok: true, id: data.id };
}

export async function updateAlbum(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const parsed = readAlbumForm(fd);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
  const { data, error } = await (await db()).from("photo_albums").update(parsed.data).eq("id", id).select("id");
  if (error) return fail(dbMessage(error, SLUG_DUP));
  if (!data?.length) return fail("السجل غير موجود.");
  published();
  return ok("حُفظ الألبوم.");
}

export async function setAlbumPublished(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const publish = fd.get("publish") === "1";
  const sb = await db();
  if (publish) {
    const { data: a } = await sb.from("photo_albums").select("archived_at, deleted_at").eq("id", id).maybeSingle();
    if (a?.archived_at || a?.deleted_at) return fail("استرجع الألبوم من الأرشيف أو سلة المحذوفات أولاً.");
    const { count } = await sb
      .from("album_photos")
      .select("id", { count: "exact", head: true })
      .eq("album_id", id)
      .eq("upload_status", "ready")
      .eq("is_published", true)
      .is("deleted_at", null);
    if (!count) return fail("لا يمكن نشر ألبوم بلا صور ظاهرة جاهزة.");
  }
  const { data, error } = await sb.from("photo_albums").update({ is_published: publish }).eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("السجل غير موجود.");
  published();
  return ok(publish ? "نُشر الألبوم." : "أُخفي الألبوم وصوره من الموقع فوراً.");
}

/** Archive / trash / restore: soft states. Archived or trashed albums are never visible to the public (RLS). */
export async function setAlbumState(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const op = str(fd, "op");
  const now = new Date().toISOString();
  const patch: Record<string, unknown> | null =
    op === "archive" ? { archived_at: now, is_published: false }
    : op === "unarchive" ? { archived_at: null }
    : op === "trash" ? { deleted_at: now, is_published: false }
    : op === "untrash" ? { deleted_at: null }
    : null;
  if (!patch) return fail("طلب غير صالح.");
  const { data, error } = await (await db()).from("photo_albums").update(patch).eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("السجل غير موجود.");
  published();
  const msg: Record<string, string> = {
    archive: "نُقل الألبوم إلى الأرشيف وأُخفي من الموقع.",
    unarchive: "أُعيد الألبوم من الأرشيف (مخفياً؛ انشره عند الجاهزية).",
    trash: "نُقل الألبوم إلى سلة المحذوفات. يمكن استرجاعه.",
    untrash: "استُرجع الألبوم من سلة المحذوفات (مخفياً).",
  };
  return ok(msg[op]);
}

/** Hard delete: only from the trash, only after typing the slug. The RPC deletes rows and enqueues storage cleanup. */
export async function purgeAlbum(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const confirmSlug = str(fd, "confirm_slug");
  const sb = await db();
  const { data: a } = await sb.from("photo_albums").select("slug, deleted_at").eq("id", id).maybeSingle();
  if (!a) return fail("السجل غير موجود.");
  if (!a.deleted_at) return fail("انقل الألبوم إلى سلة المحذوفات أولاً.");
  if (confirmSlug !== a.slug) return fail("المعرّف المكتوب لا يطابق معرّف الألبوم.");
  const { error } = await sb.rpc("purge_album", { p_id: id, p_confirm_slug: confirmSlug });
  if (error) return fail(dbMessage(error));
  updateTag(TAGS.albums);
  redirect("/admin/albums?view=trash");
}

// ------------------------------------------------------------------ uploads (v2, migration 0025)
/**
 * Upload flow (one call per file; the browser runs a few files in parallel):
 *   1. reserveAlbumUpload  — validates name/format/size/sha256, dedupes, creates the row `uploading` at a fixed
 *                            path. The storage policy lets an admin write ONLY at a reserved `uploading` path.
 *   2. (browser) straight to the store — TUS with the admin's own JWT on Supabase, or multipart on short-lived URLs
 *      on S3 (s3-upload-actions.ts). No file passes through Vercel. The row's storage_provider says which.
 *   3. completeAlbumUpload — checks the object exists and its size matches, flips the row to `pending`, and starts
 *                            processing AFTER the response (next/server after()); the cron worker is the fallback.
 * Resume: choosing the same file again (same sha256) returns the same reservation, so the TUS client continues
 * the stored partial upload instead of starting over.
 */
export type ReserveInput = { name: string; size: number; sha256: string; format: FormatId };
export type Reserved =
  | { ok: true; photoId: string; path: string; contentType: string; provider: AlbumProvider; resumed: boolean; warning?: string }
  | { ok: false; message: string; skipped?: boolean; photoId?: string };

type Dup = { album_id: string; album_title: string; photo_id: string };

export async function reserveAlbumUpload(albumId: string, f: ReserveInput): Promise<Reserved> {
  if (!(await guard(ADMIN_ROLES))) return { ok: false, message: FORBIDDEN.message ?? "غير مصرّح." };
  if (!isUuid(albumId) || !f || typeof f !== "object") return { ok: false, message: "طلب غير صالح." };
  const name = String(f.name ?? "").slice(0, 200);
  const size = Number(f.size ?? 0);
  const sha = String(f.sha256 ?? "").toLowerCase();
  const format = String(f.format ?? "") as FormatId;
  const def = FORMATS[format];
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (!def || !def.exts.includes(ext)) return { ok: false, message: "نوع الملف غير مدعوم، أو امتداده لا يطابق محتواه." };
  if (!(size > 0)) return { ok: false, message: "الملف فارغ." };
  if (size > maxBytesFor(format)) return { ok: false, message: `الملف أكبر من الحد (${fmtMb(maxBytesFor(format))}).` };
  if (!SHA256_RE.test(sha)) return { ok: false, message: "تعذّر حساب بصمة الملف." };
  const sb = await db();
  const { data: album } = await sb.from("photo_albums").select("id, deleted_at").eq("id", albumId).maybeSingle();
  if (!album || album.deleted_at) return { ok: false, message: "الألبوم غير موجود أو في سلة المحذوفات." };

  const dup = await sb.rpc("find_duplicate_photo", { p_sha256: sha });
  const dups = ((dup.data ?? []) as Dup[]).filter(Boolean);
  const same = dups.find((d) => d.album_id === albumId);
  if (same) {
    const { data: p } = await sb.from("album_photos").select("id, upload_status, storage_path_original, mime, storage_provider").eq("id", same.photo_id).maybeSingle();
    if (p && p.mime === def.mime) {
      // An unfinished upload of this very file: hand back the same reservation (the browser resumes it).
      if (p.upload_status === "uploading") return { ok: true, photoId: p.id, path: p.storage_path_original, contentType: def.mime, provider: p.storage_provider, resumed: true };
      // A dead row from an interrupted session (failed/pending, nothing stored): reopen it for this upload.
      if (p.upload_status === "failed" || p.upload_status === "pending") {
        const stored = await albumStore(p.storage_provider, sb).head(p.storage_path_original);
        if (!stored) {
          const re = await sb.rpc("album_upload_reopen", { p_photo_id: p.id, p_bytes: size });
          if (!re.error && re.data === true) return { ok: true, photoId: p.id, path: p.storage_path_original, contentType: def.mime, provider: p.storage_provider, resumed: true };
        }
      }
    }
    return { ok: false, skipped: true, photoId: same.photo_id, message: "الصورة موجودة في هذا الألبوم — تم تخطيها." };
  }
  const provider = albumWriteProvider();
  if (provider === "misconfigured") return { ok: false, message: "إعداد التخزين غير مكتمل — لم يبدأ الرفع." };
  const other = dups.find((d) => d.album_id !== albumId);
  const { data: last } = await sb.from("album_photos").select("sort_order").eq("album_id", albumId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const photoId = randomUUID();
  const path = albumObjectPath(albumId, photoId, format);
  const ins = await sb
    .from("album_photos")
    .insert({ id: photoId, album_id: albumId, storage_path_original: path, mime: def.mime, bytes: size, sha256: sha, sort_order: (last?.sort_order ?? 0) + 10, upload_status: "uploading", storage_provider: provider })
    .select("id")
    .single();
  if (ins.error || !ins.data) {
    return ins.error?.code === "23505" ? { ok: false, skipped: true, message: "الصورة موجودة في هذا الألبوم — تم تخطيها." } : { ok: false, message: dbMessage(ins.error) };
  }
  return { ok: true, photoId, path, contentType: def.mime, provider, resumed: false, warning: other ? `تنبيه: الصورة نفسها موجودة في ألبوم «${other.album_title}».` : undefined };
}

/**
 * Step 2b (optional): where the browser may store the web copies it made (client-variants.ts), so no image is decoded
 * on Vercel. Only for an open reservation (`uploading`) and only the two fixed variant paths of that photo. S3: one
 * PUT URL per copy bound to type and exact length. Supabase: a one-time signed upload token per path (minted with the
 * service role after this admin check). Nothing here is trusted later: completeAlbumUpload re-checks the stored copies.
 */
export type VariantTargets =
  | { ok: true; provider: "s3"; urls: Record<VariantKey, string> }
  | { ok: true; provider: "supabase"; tokens: Record<VariantKey, { path: string; token: string }> }
  | { ok: false };
export async function signVariantUploads(photoId: string, sizes: Record<VariantKey, number>): Promise<VariantTargets> {
  if (!(await guard(ADMIN_ROLES)) || !isUuid(photoId) || !sizes || typeof sizes !== "object") return { ok: false };
  const keys: VariantKey[] = ["thumb", "display"];
  if (keys.some((k) => !Number.isInteger(sizes[k]) || sizes[k] <= 0 || sizes[k] > CLIENT_VARIANT_MAX_BYTES[k])) return { ok: false };
  const sb = await db();
  const { data: p } = await sb.from("album_photos").select("id, album_id, storage_path_original, storage_provider").eq("id", photoId).eq("upload_status", "uploading").is("deleted_at", null).maybeSingle();
  if (!p) return { ok: false };
  const paths = variantPaths(p.storage_path_original);
  try {
    if (p.storage_provider === "s3") {
      const [thumb, display] = await Promise.all(keys.map((k) => s3SignPut(paths[k], "image/webp", sizes[k])));
      return { ok: true, provider: "s3", urls: { thumb, display } };
    }
    const bucket = createAdminClient().storage.from(ALBUM_BUCKET);
    const signed = await Promise.all(keys.map((k) => bucket.createSignedUploadUrl(paths[k], { upsert: true })));
    if (signed.some((r) => r.error || !r.data)) return { ok: false };
    return { ok: true, provider: "supabase", tokens: { thumb: { path: paths.thumb, token: signed[0].data!.token }, display: { path: paths.display, token: signed[1].data!.token } } };
  } catch {
    return { ok: false };
  }
}

/**
 * Step 3: the browser says the upload finished. Trust nothing: the object must exist with the reserved size.
 * `client`: the browser also stored web copies (step 2b) and reports the original's pixel size. When the copies pass
 * the checks the photo is ready at once and no worker runs; otherwise the server worker processes it as before.
 */
export async function completeAlbumUpload(photoId: string, client?: { width: number; height: number }): Promise<{ ok: boolean; message?: string }> {
  if (!(await guard(ADMIN_ROLES))) return { ok: false, message: FORBIDDEN.message };
  if (!isUuid(photoId)) return { ok: false, message: "طلب غير صالح." };
  const sb = await db();
  const { data: p } = await sb.from("album_photos").select("id, upload_status, storage_path_original, bytes, mime, storage_provider, s3_upload_id").eq("id", photoId).is("deleted_at", null).maybeSingle();
  if (!p) return { ok: false, message: "الصورة غير موجودة." };
  if (p.upload_status !== "uploading") return { ok: ["pending", "processing", "ready"].includes(p.upload_status) }; // repeated call: idempotent
  const store = albumStore(p.storage_provider, sb);
  const assembled = p.storage_provider === "s3" ? await assembleS3(sb, p) : null;
  if (assembled) return { ok: false, message: assembled };
  const info = await store.head(p.storage_path_original);
  if (!info) return { ok: false, message: "الملف لم يكتمل رفعه بعد." };
  const stored = info.size;
  const format = (Object.keys(FORMATS) as FormatId[]).find((k) => FORMATS[k].mime === p.mime);
  if (!format || stored <= 0 || stored !== Number(p.bytes) || stored > maxBytesFor(format)) {
    // Incomplete or tampered object: remove it so the same reservation can be uploaded again.
    await store.remove([p.storage_path_original]);
    return { ok: false, message: "حجم الملف المرفوع لا يطابق الملف الأصلي — أعد المحاولة." };
  }
  if (client && validDimensions(client, ALBUM_MAX_PIXELS)) {
    const admin = createAdminClient() as unknown as SB;
    const accepted = await acceptClientVariants({ store: albumStore(p.storage_provider, admin), admin }, p, client, format).catch(() => "fallback" as const);
    if (accepted === "ready") {
      updateTag(TAGS.albums); // a published album shows the new photo on the next visit
      return { ok: true };
    }
    if (accepted === "queued") {
      scheduleWorker();
      return { ok: true };
    }
  }
  const up = await sb.rpc("album_upload_complete", { p_photo_id: photoId });
  if (up.error) return { ok: false, message: dbMessage(up.error) };
  if (up.data !== true) return { ok: false, message: "تغيّرت حالة الصورة أثناء الرفع — حدّث الصفحة." };
  scheduleWorker();
  return { ok: true };
}

/** Heavy work after the response (and in the cron worker if this instance stops): the admin is never blocked.
 *  Only reached for files the browser could not prepare (RAW, TIFF, or no WebP encoder). */
function scheduleWorker() {
  after(async () => {
    try {
      const r = await runPhotoJobsIfIdle({ limit: 2, budgetMs: 40_000, totalMs: 40_000 });
      if (!r) return; // a run is already active in this instance: it runs again for this file (coalesced)
      console.info(`[album-upload] after-complete worker: claimed ${r.claimed}, ready ${r.ready}, failed ${r.failed}, ${r.ms} ms`);
    } catch (e) {
      console.error("[album-upload] after-complete worker error (the cron worker retries):", e instanceof Error ? e.message : e);
    }
  });
}

/** S3: turn the stored parts into the object. The parts are S3's own list, never the browser's; a repeated call finds
 *  the object already assembled. Returns a message when the upload is not whole yet. */
async function assembleS3(sb: SB, p: { id: string; storage_path_original: string; bytes: number; s3_upload_id: string | null }): Promise<string | null> {
  try {
    if (!p.s3_upload_id) return (await s3Head(p.storage_path_original)) ? null : "الملف لم يكتمل رفعه بعد.";
    const parts = await s3MultipartParts(p.storage_path_original, p.s3_upload_id);
    if (!parts) return (await s3Head(p.storage_path_original)) ? null : "انتهت صلاحية الرفع — أعد اختيار الملف.";
    const size = Number(p.bytes);
    if (partsProblem(parts, size, partSizeFor(size))) return "الملف لم يكتمل رفعه بعد.";
    await s3MultipartComplete(p.storage_path_original, p.s3_upload_id, parts);
    return null;
  } catch {
    return "تعذّر تأكيد الرفع — أعد المحاولة.";
  }
}

/** Cancel one upload: drop the reservation (and any stored object) while it is still `uploading`.
 *  The row goes first, conditionally: if completeAlbumUpload already flipped it to `pending`, nothing is
 *  deleted (the confirmed original is kept); only after the row is gone is its object removed. */
export async function cancelAlbumUpload(photoId: string): Promise<void> {
  if (!(await guard(ADMIN_ROLES)) || !isUuid(photoId)) return;
  const sb = await db();
  const { data: gone } = await sb.from("album_photos").delete().eq("id", photoId).eq("upload_status", "uploading").select("storage_path_original, storage_provider, s3_upload_id");
  const row = gone?.[0];
  if (!row) return;
  // Parts and object are also covered by the abort rule and the cleanup queue, so a failure here leaves no lasting orphan.
  if (row.s3_upload_id) await s3MultipartAbort(row.storage_path_original, row.s3_upload_id).catch(() => undefined);
  await albumStore(row.storage_provider, sb).remove([row.storage_path_original]).catch(() => undefined);
}

export type PhotoStatus = { id: string; status: "uploading" | "pending" | "processing" | "ready" | "failed"; error: string | null; attempts: number };

async function statuses(sb: SB, where: { albumId?: string; ids?: string[] }): Promise<PhotoStatus[]> {
  const { data } = await allRowsResult((a, b) => {
    let q = sb.from("album_photos").select("id, upload_status, last_error, attempts").is("deleted_at", null);
    if (where.ids) q = q.in("id", where.ids);
    if (where.albumId) q = q.eq("album_id", where.albumId);
    return q.order("id").range(a, b);
  });
  // requeue_album_photos parks rows as failed / attempts 0 / "requeued by admin" = waiting in the queue.
  return (data ?? []).map((r) => {
    const queued = r.upload_status === "failed" && r.last_error === "requeued by admin";
    return { id: r.id, status: queued ? "pending" : r.upload_status, error: queued ? null : (r.last_error ?? null), attempts: r.attempts ?? 0 };
  });
}

/**
 * Step 2 (immediate feedback only): run the same server-side worker the cron uses, limited to the given
 * photos. If this request dies, the cron finishes the job; the result is just the current DB state.
 */
export async function processUploadedPhotos(albumId: string, photoIds: string[]): Promise<PhotoStatus[]> {
  if (!(await guard(ADMIN_ROLES))) return [];
  const ids = (Array.isArray(photoIds) ? photoIds : []).filter(isUuid).slice(0, ALBUM_MAX_FILES_PER_BATCH);
  if (!isUuid(albumId) || !ids.length) return [];
  const sb = await db();
  // Skip the 2-minute "browser may still be uploading" grace: these uploads are confirmed finished.
  for (const id of ids) await sb.rpc("requeue_album_photos", { p_album_id: albumId, p_photo_id: id });
  try {
    await runPhotoJobs({ limit: Math.min(ids.length, 8) });
  } catch {
    /* the cron worker retries */
  }
  return statuses(sb, { ids });
}

/** Polling: current state of the given photos (the uploader follows them from «جارٍ التجهيز» to «جاهز»). */
export async function getPhotoStatuses(albumId: string, photoIds: string[]): Promise<PhotoStatus[] | null> {
  // null = not allowed / bad request (the uploader keeps waiting) — distinct from "these photos no longer exist"
  if (!(await guard(ADMIN_ROLES)) || !isUuid(albumId)) return null;
  const ids = (Array.isArray(photoIds) ? photoIds : []).filter(isUuid).slice(0, ALBUM_MAX_FILES_PER_BATCH);
  if (!ids.length) return [];
  return statuses(await db(), { albumId, ids });
}

/** Resume after reload: photos of this album that are not finished yet (pending/processing/failed). */
export async function getUnfinishedPhotos(albumId: string): Promise<PhotoStatus[]> {
  if (!(await guard(ADMIN_ROLES)) || !isUuid(albumId)) return [];
  return (await statuses(await db(), { albumId })).filter((s) => s.status !== "ready");
}

/** The browser could not upload the original: drop the still-empty pending row so a retry can re-prepare
 *  the same file (the sha256 unique index would otherwise flag it as a duplicate). Only rows whose object
 *  does not exist are removed. */
export async function discardFailedUpload(photoId: string): Promise<void> {
  if (!(await guard(ADMIN_ROLES)) || !isUuid(photoId)) return;
  const sb = await db();
  const { data: p } = await sb.from("album_photos").select("storage_path_original, upload_status, storage_provider").eq("id", photoId).maybeSingle();
  if (!p || p.upload_status !== "pending") return;
  if (await albumStore(p.storage_provider, sb).head(p.storage_path_original)) return; // the object arrived after all: let the queue process it
  await sb.from("album_photos").delete().eq("id", photoId).eq("upload_status", "pending");
}

/** «إعادة المحاولة»: fresh attempt budget (requeue RPC), then process now. */
export async function retryPhoto(albumId: string, photoId: string): Promise<PhotoStatus[]> {
  return processUploadedPhotos(albumId, [photoId]);
}

/** «إعادة المحاولة» form for a failed/pending photo in the grid. */
export async function retryAlbumVariants(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const p = await photoOf(await db(), id);
  if (!p) return fail("الصورة غير موجودة.");
  const [s] = await processUploadedPhotos(p.album_id, [id]);
  published();
  return s?.status === "ready" ? ok("أُنشئت المعاينات.") : fail(s?.status === "failed" ? `فشلت المعالجة: ${s.error ?? ""}` : "أُضيفت إلى طابور المعالجة؛ ستكتمل خلال دقائق.");
}

export async function refreshAlbum(): Promise<void> {
  if (!(await guard(ADMIN_ROLES))) return; // public cache busting is admin-only
  updateTag(TAGS.albums);
  refresh();
}

// ------------------------------------------------------------------ photos
async function photoOf(sb: SB, id: string) {
  const { data } = await sb.from("album_photos").select("id, album_id, upload_status, deleted_at").eq("id", id).maybeSingle();
  return data as { id: string; album_id: string; upload_status: string; deleted_at: string | null } | null;
}

export async function setAlbumCover(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await db();
  const p = await photoOf(sb, id);
  if (!p || p.deleted_at) return fail("الصورة غير موجودة.");
  if (p.upload_status !== "ready") return fail("الصورة لم تجهز بعد.");
  const { error } = await sb.from("photo_albums").update({ cover_photo_id: id }).eq("id", p.album_id);
  if (error) return fail(dbMessage(error));
  published();
  return ok("أصبحت صورة الغلاف.");
}

export async function setPhotoPublished(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const publish = fd.get("publish") === "1";
  const sb = await db();
  if (publish) {
    const { data: p } = await sb.from("album_photos").select("upload_status").eq("id", id).maybeSingle();
    if (p && p.upload_status !== "ready") return fail("الصورة لسا مش جاهزة (ما اكتملت نسخة العرض) — بتقدر تظهرها بعد ما تجهز.");
  }
  const { data, error } = await sb.from("album_photos").update({ is_published: publish }).eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("الصورة غير موجودة.");
  published();
  return ok(publish ? "أصبحت الصورة ظاهرة." : "أُخفيت الصورة من الموقع.");
}

export async function setPhotoAlt(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const alt = altTextSchema.safeParse(str(fd, "alt_text"));
  if (!alt.success) return fail(alt.error.issues[0]?.message ?? "نص غير صالح.");
  const { data, error } = await (await db()).from("album_photos").update({ alt_text: alt.data || null }).eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("الصورة غير موجودة.");
  published();
  return ok("حُفظ الوصف.");
}

async function renumber(sb: SB, albumId: string, orderedIds: string[]): Promise<string | null> {
  const { data: rows, error } = await allRowsResult((a, b) => sb.from("album_photos").select("id, sort_order").eq("album_id", albumId).is("deleted_at", null).order("sort_order").order("created_at").order("id").range(a, b));
  if (error || !rows) return dbMessage(error);
  const order = leadingOrder(rows.map((r) => r.id as string), orderedIds);
  const current = new Map(rows.map((r) => [r.id, r.sort_order]));
  for (let k = 0; k < order.length; k++) {
    const want = (k + 1) * 10;
    if (current.get(order[k]) === want) continue;
    const u = await sb.from("album_photos").update({ sort_order: want }).eq("id", order[k]).eq("album_id", albumId);
    if (u.error) return dbMessage(u.error);
  }
  return null;
}

/** Up/down buttons: swap with the neighbour, renumber 10, 20, … */
export async function movePhoto(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const dir = fd.get("dir") === "up" ? -1 : 1;
  const sb = await db();
  const p = await photoOf(sb, id);
  if (!p) return fail("الصورة غير موجودة.");
  const { data: rows, error } = await allRowsResult((a, b) => sb.from("album_photos").select("id").eq("album_id", p.album_id).is("deleted_at", null).order("sort_order").order("created_at").order("id").range(a, b));
  if (error || !rows) return fail(dbMessage(error));
  const ids = rows.map((r) => r.id as string);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return ok("لا تغيير.");
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const err = await renumber(sb, p.album_id, ids);
  if (err) return fail(err);
  published();
  return ok("تغيّر الترتيب.");
}

/** Capture time read from the file's EXIF in the browser (exif-date.ts). Best effort: before migration 0054 the
 *  column does not exist and this quietly does nothing; it never affects the upload itself. */
export async function setPhotoTakenAt(photoId: string, takenAt: string): Promise<void> {
  if (!(await guard(ADMIN_ROLES))) return;
  if (!isUuid(photoId) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(takenAt)) return;
  await (await db()).from("album_photos").update({ taken_at: takenAt } as never).eq("id", photoId).is("deleted_at", null);
}

/** Capture times of an album's photos (id → taken_at), or an empty map before migration 0054. */
export async function photoTakenTimes(albumId: string): Promise<Map<string, string>> {
  if (!(await guard(ADMIN_ROLES)) || !isUuid(albumId)) return new Map();
  const { data, error } = await (await db()).from("album_photos").select("id, taken_at" as never).eq("album_id", albumId).is("deleted_at", null);
  if (error || !data) return new Map();
  return new Map((data as unknown as { id: string; taken_at: string | null }[]).filter((r) => r.taken_at).map((r) => [r.id, r.taken_at!]));
}

/** Drag & drop: the full new order of the album's photo ids. */
export async function reorderPhotos(albumId: string, orderedIds: string[]): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  if (!isUuid(albumId) || !Array.isArray(orderedIds) || !orderedIds.every(isUuid) || orderedIds.length > 5000) return fail("طلب غير صالح.");
  const err = await renumber(await db(), albumId, orderedIds);
  if (err) return fail(err);
  published();
  return ok("حُفظ الترتيب.");
}

/**
 * «اختر الصور التي تريد أن تظهر أولاً»: a settled batch joins the album's leading photos (flag leads_album,
 * migration 0064) — earlier leading photos first, then this batch, then every other photo in its order.
 * Before the migration is applied the batch still goes first; only the memory of earlier batches is missing.
 */
export async function putPhotosFirst(albumId: string, batch: string[]): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  if (!isUuid(albumId) || !Array.isArray(batch) || !batch.length || !batch.every(isUuid) || batch.length > 5000) return fail("طلب غير صالح.");
  const sb = await db();
  const lead = await allRowsResult((a, b) =>
    sb.from("album_photos").select("id").eq("album_id", albumId).eq("leads_album", true).is("deleted_at", null).order("sort_order").order("created_at").order("id").range(a, b),
  );
  const earlier = lead.error || !lead.data ? [] : lead.data.map((r) => r.id as string);
  if (!lead.error) {
    for (let k = 0; k < batch.length; k += 200) {
      const u = await sb.from("album_photos").update({ leads_album: true }).eq("album_id", albumId).in("id", batch.slice(k, k + 200));
      if (u.error) return fail(dbMessage(u.error));
    }
  }
  const err = await renumber(sb, albumId, groomFirst(earlier, batch));
  if (err) return fail(err);
  published();
  return ok("الصور المختارة صارت في أول الألبوم.");
}

/** Soft delete (trash). Files stay until the album is purged; restorable. Cover is cleared if needed. */
export async function trashPhoto(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await db();
  const p = await photoOf(sb, id);
  if (!p) return fail("الصورة غير موجودة.");
  const { error } = await sb.from("album_photos").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return fail(dbMessage(error));
  await sb.from("photo_albums").update({ cover_photo_id: null }).eq("id", p.album_id).eq("cover_photo_id", id);
  published();
  return ok("نُقلت الصورة إلى سلة المحذوفات.");
}

export async function restorePhoto(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const { data, error } = await (await db()).from("album_photos").update({ deleted_at: null }).eq("id", id).select("id");
  if (error) return fail(dbMessage(error, { "23505": "نسخة مطابقة من الصورة موجودة في الألبوم." }));
  if (!data?.length) return fail("الصورة غير موجودة.");
  published();
  return ok("استُرجعت الصورة.");
}

export type AltSaveResult = {
  ok: boolean;
  message: string;
  results: { id: string; ok: boolean; message?: string; conflict?: boolean; current?: string }[];
};

/**
 * «حفظ الأوصاف»: several alt texts of ONE album at once. Each row is validated and saved on its own, so one bad value
 * (too long, photo gone, edited elsewhere) never blocks the others; the result says which rows failed and why.
 * - Only rows of this album are touched (album_id filter) and the admin RLS policies still apply to every row.
 * - Optimistic concurrency: each item carries `expected` — the text the editor last loaded/saved. The update only
 *   applies while the stored text is still that value (one conditional UPDATE); if someone changed it meanwhile the row
 *   is reported as a conflict with the current text, and nothing is overwritten silently.
 * - Texts are saved exactly as typed (trimmed) — nothing is generated.
 */
export async function setPhotoAlts(albumId: string, items: { id: string; alt: string; expected: string }[]): Promise<AltSaveResult> {
  if (!(await guard(ADMIN_ROLES))) return { ok: false, message: FORBIDDEN.message ?? "غير مصرّح.", results: [] };
  if (!isUuid(albumId) || !Array.isArray(items) || !items.length || items.length > 500) return { ok: false, message: "طلب غير صالح.", results: [] };
  const sb = await db();
  const results: AltSaveResult["results"] = [];
  for (const it of items) {
    const id = String(it?.id ?? "");
    if (!isUuid(id)) {
      results.push({ id, ok: false, message: "طلب غير صالح." });
      continue;
    }
    const alt = altTextSchema.safeParse(String(it?.alt ?? ""));
    if (!alt.success) {
      results.push({ id, ok: false, message: alt.error.issues[0]?.message ?? "نص غير صالح." });
      continue;
    }
    // compared exactly as stored: trimming would never match legacy text with stray spaces (stuck in "conflict")
    const expected = String(it?.expected ?? "");
    let q = sb.from("album_photos").update({ alt_text: alt.data || null }).eq("id", id).eq("album_id", albumId);
    q = expected ? q.eq("alt_text", expected) : q.or("alt_text.is.null,alt_text.eq.");
    const { data, error } = await q.select("id");
    if (error) {
      results.push({ id, ok: false, message: dbMessage(error) });
      continue;
    }
    if (data?.length) {
      results.push({ id, ok: true });
      continue;
    }
    // Nothing updated: either the photo is not in this album (or not visible to this admin), or its text changed.
    const { data: now } = await sb.from("album_photos").select("alt_text").eq("id", id).eq("album_id", albumId).maybeSingle();
    if (!now) results.push({ id, ok: false, message: "الصورة غير موجودة في هذا الألبوم." });
    else
      results.push({
        id,
        ok: false,
        conflict: true,
        current: now.alt_text ?? "",
        message: "تغيّر هذا الوصف من مكان آخر بعد فتح الصفحة، فلم يُحفظ فوقه. النص الحالي معروض تحت الحقل؛ اختر ما تريده واحفظ من جديد.",
      });
  }
  const failed = results.filter((r) => !r.ok).length;
  if (failed < results.length) published();
  return {
    ok: failed === 0,
    message: failed === 0 ? `حُفظت الأوصاف (${results.length}).` : `حُفظ ${results.length - failed} من ${results.length}؛ تعذّر حفظ ${failed} — راجع الحقول المعلّمة.`,
    results,
  };
}
