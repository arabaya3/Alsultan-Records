"use server";

import { randomBytes } from "node:crypto";
import { refresh, updateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { TAGS } from "@/lib/cache-tags";
import { expireAgainAfterSettling } from "@/lib/expire-after-settling";
import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { dbMessage, fail, FORBIDDEN, isUuid, ok, uuid, type ActionResult } from "@/features/admin/result";
import { liveCounts } from "./ingest";
import { normalizeLiveFolder } from "./rules";

const db = async () => (await createClient()) as unknown as SupabaseClient;

/** «تصوير لايف» on/off. The first switch-on creates the album's folder name (live_token); it stays the same afterwards,
 *  so the camera setting keeps working for the whole event. Switching on starts a new counter session. */
export async function setLiveMode(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const on = fd.get("on") === "1";
  const sb = await db();
  const { data: a, error: readErr } = await sb.from("photo_albums").select("live_token, archived_at, deleted_at").eq("id", id).maybeSingle();
  if (readErr || !a) return fail("الألبوم غير موجود.");
  if (on && (a.archived_at || a.deleted_at)) return fail("استرجع الألبوم من الأرشيف أو سلة المحذوفات أولاً.");
  const patch = on ? { live_mode: true, live_started_at: new Date().toISOString(), live_token: a.live_token ?? randomBytes(16).toString("hex") } : { live_mode: false };
  const { data, error } = await sb.from("photo_albums").update(patch).eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("السجل غير موجود.");
  updateTag(TAGS.albums);
  expireAgainAfterSettling(TAGS.albums);
  refresh();
  return ok(on ? "بدأ التصوير اللايف: كل صورة تصل من الكاميرا تظهر في الألبوم." : "توقف التصوير اللايف. الصور الجديدة تصل مخفية حتى تظهرها.");
}

/** Short camera folder name (migration 0066), e.g. "wedding". Empty clears it; the long folder always keeps working. */
export async function setLiveFolder(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const raw = String(fd.get("folder") ?? "").trim();
  const folder = raw ? normalizeLiveFolder(raw) : null;
  if (raw && !folder) return fail("اسم المجلد: أحرف إنجليزية صغيرة وأرقام و - فقط، من 2 إلى 31 حرفاً، مثل wedding.");
  const sb = await db();
  const { data, error } = await sb.from("photo_albums").update({ live_folder: folder }).eq("id", id).select("id");
  if (error) return fail(error.code === "23505" ? "هذا الاسم مستخدم لألبوم آخر. اختر اسماً غيره." : dbMessage(error));
  if (!data?.length) return fail("السجل غير موجود.");
  refresh();
  return ok(folder ? `صار مجلد الكاميرا: ${folder}` : "أُلغي الاسم القصير. يبقى المجلد الطويل يعمل.");
}

/** Live counter for the admin card (polled every few seconds while live). */
export async function liveStatus(albumId: string): Promise<{ received: number; ready: number } | null> {
  if (!(await guard(ADMIN_ROLES)) || !isUuid(albumId)) return null;
  const sb = await db();
  const { data: a } = await sb.from("photo_albums").select("live_started_at").eq("id", albumId).maybeSingle();
  if (!a) return null;
  return liveCounts(sb, albumId, a.live_started_at ?? null);
}
