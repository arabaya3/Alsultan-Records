"use server";

import { refresh, revalidateTag, updateTag } from "next/cache";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { TAGS } from "@/lib/cache-tags";
import { expireAgainAfterSettling } from "@/lib/expire-after-settling";
import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { dbMessage, fail, FORBIDDEN, isUuid, ok, str, uuid, type ActionResult } from "@/features/admin/result";
import { groupFinishedAlbums, runFaceJobs } from "@/features/face-grouping/runner";

/**
 * Admin actions for «الأشخاص» of an album (migrations 0050, 0051). Owner and admin only.
 * As with facebook_album_posts, the tables are written by the server (service role) AFTER the role check here; every
 * action re-reads the rows it touches by album, so an id from another album does nothing.
 */
type SB = SupabaseClient;
const service = () => createAdminClient() as unknown as SB;

/** What visitors see may have changed: expire the public albums cache and refresh this admin view. */
function changed(publicToo = true) {
  if (publicToo) {
    updateTag(TAGS.albums);
    expireAgainAfterSettling(TAGS.albums);
  }
  refresh();
}

/** Analysis continues after the response; the cron worker takes over whatever is left. When this album has nothing
 *  left to analyse, its free faces are grouped here too (a grouping that failed earlier is repeated; it is idempotent). */
function kickWorker(albumId: string) {
  after(async () => {
    try {
      const r = await runFaceJobs({ budgetMs: 40_000 });
      const regrouped = r.claimed ? 0 : await groupFinishedAlbums(service(), [albumId]);
      if (regrouped) revalidateTag(TAGS.albums, "max");
      console.info(`[faces] admin kick: claimed ${r.claimed}, done ${r.done}, failed ${r.failed}, grouped ${r.grouped + regrouped}, ${r.ms} ms`);
    } catch (e) {
      console.error("[faces] admin kick error (the cron worker retries):", e instanceof Error ? e.message : e);
    }
  });
}

async function personOf(sb: SB, id: string): Promise<{ id: string; album_id: string; name: string | null; status: string } | null> {
  const { data } = await sb.from("album_people").select("id, album_id, name, status").eq("id", id).maybeSingle();
  return data ?? null;
}

const NAME_MAX = 80;
function cleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

// ------------------------------------------------------------------ album switches
/** Turn face grouping on (with the consent attestation) or off. Off stops new analysis; reviewed groups stay. */
export async function setPeopleGrouping(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const on = fd.get("on") === "1";
  const sb = service();
  const { data: a } = await sb.from("photo_albums").select("id, deleted_at").eq("id", id).maybeSingle();
  if (!a) return fail("الألبوم غير موجود.");
  if (on) {
    if (a.deleted_at) return fail("استرجع الألبوم من سلة المحذوفات أولاً.");
    if (fd.get("consent") !== "1") return fail("أكّد وجود موافقة أصحاب الصور قبل تفعيل التجميع.");
    // the owner's «تلقائي» switch (0051): the groups publish themselves, so the visitor view goes on with the grouping
    const { data: s } = await sb.from("app_settings").select("album_people_auto").eq("id", 1).maybeSingle();
    const auto = s?.album_people_auto === true;
    const { error } = await sb.from("photo_albums").update({ people_grouping: true, people_consent_at: new Date().toISOString(), people_consent_by: me.userId, ...(auto ? { people_public: true } : {}) }).eq("id", id);
    if (error) return fail(dbMessage(error));
    kickWorker(id);
    changed(auto);
    return ok(auto ? "فُعّل التجميع. يبدأ تحليل الصور في الخلفية، وتُنشر المجموعات للزوار تلقائياً عند انتهائه." : "فُعّل التجميع. يبدأ تحليل الصور في الخلفية، ويمكنك متابعة عملك.");
  }
  const { error } = await sb.from("photo_albums").update({ people_grouping: false }).eq("id", id);
  if (error) return fail(dbMessage(error));
  changed(false);
  return ok("أُوقف تحليل الصور الجديدة. المجموعات الحالية باقية كما هي.");
}

/** Show or hide «الأشخاص» for visitors of this album. Only published people are ever shown. */
export async function setPeoplePublic(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const on = fd.get("on") === "1";
  const sb = service();
  if (on) {
    const { count } = await sb.from("album_people").select("id", { count: "exact", head: true }).eq("album_id", id).eq("status", "published");
    if (!count) return fail("انشر مجموعة واحدة على الأقل قبل إظهار «الأشخاص» للزوار.");
  }
  const { data, error } = await sb.from("photo_albums").update({ people_public: on }).eq("id", id).select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("الألبوم غير موجود.");
  changed();
  return ok(on ? "يظهر عرض «الأشخاص» للزوار الآن (المجموعات المنشورة فقط)." : "أُخفي عرض «الأشخاص» عن الزوار فوراً.");
}

/** «أعد المحاولة / تابع التحليل»: failed and stuck scans go back to the queue, and the worker starts now. */
export async function retryFaceScans(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const sb = service();
  const { data: a } = await sb.from("photo_albums").select("people_grouping").eq("id", id).maybeSingle();
  if (!a?.people_grouping) return fail("فعّل تجميع صور الأشخاص لهذا الألبوم أولاً.");
  const { data, error } = await sb.rpc("requeue_face_scans", { p_album_id: id });
  if (error) return fail(dbMessage(error));
  kickWorker(id);
  changed(false);
  return ok(Number(data) > 0 ? `أُعيدت ${Number(data)} صورة إلى التحليل.` : "يتابع التحليل في الخلفية.");
}

/** Delete recognition data of the album: the face vectors only, or everything (groups included). */
export async function purgePeopleData(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  const scope = str(fd, "scope");
  if (!id || (scope !== "vectors" && scope !== "all")) return fail("طلب غير صالح.");
  const { error } = await service().rpc("album_people_purge", { p_album_id: id, p_scope: scope });
  if (error) return fail(dbMessage(error));
  changed(scope === "all");
  return ok(scope === "all" ? "حُذفت كل بيانات التعرف والمجموعات لهذا الألبوم، وأُوقف التجميع." : "حُذفت بصمات الوجوه. المجموعات المراجَعة باقية، والصور الجديدة لن تنضم إليها تلقائياً.");
}

// ------------------------------------------------------------------ people
/** Name typed by the studio. Optional: a group without a name is shown to visitors by its picture only. */
export async function savePersonName(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const id = uuid(fd, "person");
  if (!id) return fail("سجل غير صالح.");
  const name = cleanName(str(fd, "name"));
  if (name.length > NAME_MAX) return fail(`الاسم طويل (الحد ${NAME_MAX} حرفاً).`);
  const sb = service();
  const p = await personOf(sb, id);
  if (!p) return fail("المجموعة غير موجودة.");
  const { error } = await sb.from("album_people").update({ name: name || null, updated_by: me.userId }).eq("id", id);
  if (error) return fail(dbMessage(error));
  changed(p.status === "published");
  return ok(name ? "حُفظ الاسم." : "أُزيل الاسم.");
}

/** publish (a name is optional) · hide (kept, never shown, still collects the person's new photos) · draft */
export async function setPersonStatus(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const id = uuid(fd, "person");
  const status = str(fd, "status");
  if (!id || !["draft", "published", "hidden"].includes(status)) return fail("طلب غير صالح.");
  const sb = service();
  const p = await personOf(sb, id);
  if (!p) return fail("المجموعة غير موجودة.");
  const { error } = await sb.from("album_people").update({ status, updated_by: me.userId }).eq("id", id);
  if (error) return fail(dbMessage(error));
  changed();
  return ok(status === "published" ? "نُشرت المجموعة." : status === "hidden" ? "أُخفيت المجموعة عن الزوار." : "أُعيدت المجموعة إلى المراجعة.");
}

/** «انشر كل المجموعات»: every group of the album that waits for review becomes published, named or not. */
export async function publishDraftPeople(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("سجل غير صالح.");
  const { data, error } = await service().from("album_people").update({ status: "published", updated_by: me.userId }).eq("album_id", id).eq("status", "draft").select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail("لا توجد مجموعات بانتظار النشر.");
  changed();
  return ok(`نُشرت ${data.length} مجموعة.`);
}

/** Two groups of the same person become one (the target keeps its name, cover and status). */
export async function mergePeople(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const source = uuid(fd, "person");
  const target = uuid(fd, "target");
  if (!source || !target || source === target) return fail("اختر المجموعة التي تريد الدمج معها.");
  const { data, error } = await service().rpc("album_people_merge", { p_source: source, p_target: target, p_actor: me.userId });
  if (error) return fail(dbMessage(error));
  if (data !== true) return fail("المجموعتان ليستا في الألبوم نفسه.");
  changed();
  return ok("دُمجت المجموعتان.");
}

/**
 * Move photos out of a group: to another person, to a new person (this is how two people who were mixed are
 * separated), or to nobody (the photo simply stays in «كل الصور»). The decision is the studio's: automatic grouping
 * never moves these appearances again.
 */
export async function movePersonPhotos(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const id = uuid(fd, "person");
  const to = str(fd, "to");
  const photoIds = [...new Set(fd.getAll("photo").filter(isUuid))];
  if (!id || !(to === "new" || to === "none" || isUuid(to))) return fail("طلب غير صالح.");
  if (!photoIds.length) return fail("حدّد صورة واحدة على الأقل.");
  if (photoIds.length > 300) return fail("عدد الصور كبير. انقلها على دفعات (300 صورة على الأكثر).");
  const sb = service();
  const source = await personOf(sb, id);
  if (!source) return fail("المجموعة غير موجودة.");
  if (to === id) return fail("الصور في هذه المجموعة أصلاً.");

  let target: string | null = null;
  if (isUuid(to)) {
    const t = await personOf(sb, to);
    if (!t || t.album_id !== source.album_id) return fail("المجموعة المختارة ليست في هذا الألبوم.");
    target = t.id;
  }
  const { data: faces, error: readError } = await sb.from("album_faces").select("id, photo_id").eq("person_id", id).in("photo_id", photoIds);
  if (readError) return fail(dbMessage(readError));
  if (!faces?.length) return fail("هذه الصور ليست في المجموعة.");

  if (to === "new") {
    const created = await sb.from("album_people").insert({ album_id: source.album_id, updated_by: me.userId }).select("id").single();
    if (created.error || !created.data) return fail(dbMessage(created.error));
    target = created.data.id as string;
  }
  // a person appears once in a photo: where the target is already in the photo, the appearance is only removed
  let taken = new Set<string>();
  if (target) {
    const { data } = await sb.from("album_faces").select("photo_id").eq("person_id", target).in("photo_id", photoIds);
    taken = new Set((data ?? []).map((r) => r.photo_id as string));
  }
  const moveIds = faces.filter((f) => target && !taken.has(f.photo_id as string)).map((f) => f.id as string);
  const dropIds = faces.filter((f) => !target || taken.has(f.photo_id as string)).map((f) => f.id as string);
  if (moveIds.length) {
    const { error } = await sb.from("album_faces").update({ person_id: target, assigned_by: "admin" }).in("id", moveIds).eq("person_id", id);
    if (error) return fail(dbMessage(error));
  }
  if (dropIds.length) {
    const { error } = await sb.from("album_faces").update({ person_id: null, assigned_by: "admin" }).in("id", dropIds).eq("person_id", id);
    if (error) return fail(dbMessage(error));
  }
  changed();
  const n = new Set(faces.map((f) => f.photo_id)).size;
  return ok(to === "new" ? `أُنشئت مجموعة جديدة فيها ${n} صورة. يمكنك تسميتها من قائمة الأشخاص.` : to === "none" ? `أُزيلت ${n} صورة من هذه المجموعة.` : `نُقلت ${n} صورة.`, target ? { target } : undefined);
}

/** The representative picture: one of the person's own photos. */
export async function setPersonCover(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await guard(ADMIN_ROLES);
  if (!me) return FORBIDDEN;
  const id = uuid(fd, "person");
  const photo = uuid(fd, "photo");
  if (!id || !photo) return fail("طلب غير صالح.");
  const sb = service();
  const { data: face } = await sb.from("album_faces").select("id").eq("person_id", id).eq("photo_id", photo).order("size_px", { ascending: false }).limit(1).maybeSingle();
  if (!face) return fail("هذه الصورة ليست في المجموعة.");
  const { error } = await sb.from("album_people").update({ cover_face_id: face.id, updated_by: me.userId }).eq("id", id);
  if (error) return fail(dbMessage(error));
  changed();
  return ok("حُدّدت صورة الغلاف.");
}

/** Deletes the group AND its recognition data (the person's faces and vectors in this album). */
export async function deletePerson(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "person");
  if (!id) return fail("سجل غير صالح.");
  const sb = service();
  const p = await personOf(sb, id);
  if (!p) return fail("المجموعة غير موجودة.");
  // the photos are scanned already and stay so: the deleted faces are not found again
  const faces = await sb.from("album_faces").delete().eq("person_id", id);
  if (faces.error) return fail(dbMessage(faces.error));
  const { error } = await sb.from("album_people").delete().eq("id", id);
  if (error) return fail(dbMessage(error));
  changed();
  return ok("حُذفت المجموعة وبيانات التعرف الخاصة بها. الصور نفسها باقية في الألبوم.");
}
