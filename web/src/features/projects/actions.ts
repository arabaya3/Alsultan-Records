"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { pick } from "@/features/admin/query";
import { dbMessage, fail, FORBIDDEN, ok, optDate, optStr, str, uuid, type ActionResult } from "@/features/admin/result";
import { expirePublicProjects } from "@/features/publishing/public-cache";
import { retractEventPublicCopies } from "@/features/publishing/server";
import { cleanupMessage, processStorageCleanup } from "@/features/publishing/cleanup";
import { Constants } from "@/types/database";
import { autoSlug, slugWithSuffix } from "@/lib/slug";
import { createPriceQuote, readRequiredPrice } from "@/features/quotes/price-quote";
import { resolveStatus } from "@/features/options/lists";

const eventSchema = z.object({
  title: z.string().min(1, "العنوان مطلوب").max(200),
  event_type: z.string().max(120).nullable(),
  event_date: z.string().nullable(),
  venue: z.string().max(200).nullable(),
  city: z.string().max(120).nullable(),
  status: z.enum(Constants.public.Enums.event_status),
  production_note: z.string().max(5000).nullable(),
  equipment_note: z.string().max(5000).nullable(),
});

function readEvent(fd: FormData) {
  return eventSchema.safeParse({
    title: str(fd, "title"),
    event_type: optStr(fd, "event_type"),
    event_date: optDate(fd, "event_date"),
    venue: optStr(fd, "venue"),
    city: optStr(fd, "city"),
    status: baseOf(str(fd, "status")),
    production_note: optStr(fd, "production_note"),
    equipment_note: optStr(fd, "equipment_note"),
  });
}
/**
 * «الحالة» (migration 0062): the form sends a base stage ("planned"…) or a custom status "opt:<id>". The base stage
 * goes to events.status as before (all workflow logic reads it); a custom one is kept in events.status_option_id.
 * readEvent only checks the shape; readStatus resolves "opt:<id>" against the list.
 */
function baseOf(v: string): string {
  return v.startsWith("opt:") ? "planned" : v || "planned";
}
async function readStatus(sb: Awaited<ReturnType<typeof createClient>>, fd: FormData) {
  const v = str(fd, "status") || "planned";
  if (!v.startsWith("opt:")) return resolveStatus(v, []);
  const id = v.slice(4);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from("option_lists").select("id, list_key, value, label, grp, sort, active, base_status").eq("id", id).maybeSingle();
  return resolveStatus(v, data ? [data] : []);
}
const BAD_STATUS = "اختر حالة من القائمة.";
// The public page/SEO fields (public_slug, seo_*, highlight, coverage_notes) are no longer in the form (owner, 2026-12-30):
// readEvent returns only the form's columns, so an update never wipes them. New events get a public_slug from the title.
const SLUG_TAKEN = { "23505": "تعذّر إنشاء رابط عام فريد للمناسبة. أعد المحاولة." };
const PRICE_SAVE_FAILED = "حُفظت المناسبة لكن تعذّر حفظ السعر. أضفه من «عروض الأسعار».";

/** Tries the title's slug, then up to 3 suffixed variants on a unique violation (23505). */
async function withEventSlug<R extends { error: { code?: string } | null }>(title: string, date: string | null, run: (slug: string) => PromiseLike<R>): Promise<R> {
  const base = autoSlug(title, "event", date).slice(0, 120).replace(/-+$/g, "");
  let res = await run(base);
  for (let i = 0; i < 3 && res.error?.code === "23505"; i++) res = await run(slugWithSuffix(base));
  return res;
}

const newCustomerSchema = z.object({
  full_name: z.string().min(1, "اكتب اسم العميل الجديد").max(200),
  phone: z.string().max(32).nullable(),
  email: z.email("بريد العميل غير صالح").max(320).nullable(),
});

export async function createEvent(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const parsed = readEvent(fd);
  const price = readRequiredPrice(fd);
  // «+ عميل جديد» (migration 0049): the customer and the event are saved together, or neither is.
  if (fd.get("customer_mode") === "new") {
    const c = newCustomerSchema.safeParse({ full_name: str(fd, "new_full_name"), phone: optStr(fd, "new_phone"), email: optStr(fd, "new_email") });
    if (!c.success) return fail(c.error.issues[0]?.message ?? "راجع بيانات العميل.");
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
    if ("error" in price) return fail(price.error);
    const sb = await createClient();
    const st = await readStatus(sb, fd);
    if (!st) return fail(BAD_STATUS);
    const ev = { ...parsed.data, status: st.status };
    const { data, error } = await withEventSlug(ev.title, ev.event_date, async (slug) =>
      sb.rpc("create_event_with_customer", { p_customer: c.data, p_event: { ...ev, public_slug: slug } }),
    );
    if (error || !data) return fail(dbMessage(error, SLUG_TAKEN));
    // The RPC (0049) does not know status_option_id: set the custom status right after (same base stage, so it is valid).
    if (st.status_option_id) await sb.from("events").update({ status_option_id: st.status_option_id }).eq("id", data);
    const { data: row } = await sb.from("events").select("customer_id").eq("id", data).maybeSingle();
    const priceErr = row ? await createPriceQuote(sb, row.customer_id, data, price.minor, `سعر المناسبة: ${ev.title}`.slice(0, 500)) : true;
    if (priceErr) return fail(PRICE_SAVE_FAILED);
    redirect(`/admin/events/${data}${afterCreate(fd)}`);
  }
  const customerId = uuid(fd, "customer_id");
  if (!customerId) return fail("اختر العميل.");
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
  if ("error" in price) return fail(price.error);
  const sb = await createClient();
  const st = await readStatus(sb, fd);
  if (!st) return fail(BAD_STATUS);
  const ev = { ...parsed.data, ...st };
  const { data, error } = await withEventSlug(ev.title, ev.event_date, async (slug) =>
    sb.from("events").insert({ ...ev, public_slug: slug, customer_id: customerId }).select("id").single(),
  );
  if (error || !data) return fail(dbMessage(error, SLUG_TAKEN));
  if (await createPriceQuote(sb, customerId, data.id, price.minor, `سعر المناسبة: ${ev.title}`.slice(0, 500))) return fail(PRICE_SAVE_FAILED);
  redirect(`/admin/events/${data.id}${afterCreate(fd)}`);
}

/** A cover picked in «مناسبة جديدة» is uploaded by the event page (NewEventCover.tsx) once the event exists. */
const afterCreate = (fd: FormData) => (fd.get("cover_pending") === "1" ? "?cover=upload" : "");

export async function updateEvent(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const parsed = readEvent(fd);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "راجع الحقول.");
  const sb = await createClient();
  const st = await readStatus(sb, fd);
  if (!st) return fail(BAD_STATUS);
  const { error } = await sb.from("events").update({ ...parsed.data, ...st }).eq("id", id);
  if (error) return fail(dbMessage(error));
  expirePublicProjects(); // a published event's public page/lists/sitemap must not stay stale
  refresh();
  return ok("حُفظت المناسبة.");
}

/**
 * «صورة الغلاف»: one of the event's own images (admin-only, never public). An empty `cover_media_id` removes it.
 * The database (migration 0058 trigger) refuses an image of another event.
 */
export async function setEventCover(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const raw = str(fd, "cover_media_id");
  const cover = raw ? uuid(fd, "cover_media_id") : null;
  if (raw && !cover) return fail("اختر صورة صالحة.");
  const sb = await createClient();
  const { error } = await sb.from("events").update({ cover_media_id: cover }).eq("id", id);
  if (error) return fail(dbMessage(error, { "23514": "الصورة المختارة ليست من صور هذه المناسبة." }));
  refresh();
  return ok(cover ? "حُفظت صورة الغلاف." : "أُزيلت صورة الغلاف.");
}

/**
 * «حذف» = move to the trash (recoverable). Nothing is removed: media, deliverables, quotes, contracts, payments
 * and expenses stay attached; the event just stops being public. Server-enforced: guard + app.is_admin() in the RPC.
 */
export async function trashEvent(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { error } = await sb.rpc("trash_event", { p_id: id });
  if (error) return fail(dbMessage(error, { P0002: "المناسبة غير موجودة أو موجودة في سلة المحذوفات." }));
  expirePublicProjects();
  if (fd.get("from") === "detail") redirect("/admin/events?view=trash");
  return ok("نُقلت المناسبة إلى سلة المحذوفات. يمكنك استرجاعها في أي وقت.");
}

export async function restoreEvent(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { error } = await sb.rpc("restore_event", { p_id: id });
  if (error) return fail(dbMessage(error, { P0002: "المناسبة ليست في سلة المحذوفات." }));
  expirePublicProjects();
  return ok("استُرجعت المناسبة.");
}

// ------------------------------------------------------------- consent & publication
export async function setConsent(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  const status = pick(str(fd, "consent"), Constants.public.Enums.consent_status);
  if (!id || !status) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { error } = await sb.rpc("set_publication_consent", { p_event_id: id, p_status: status });
  if (error)
    return fail(
      dbMessage(error, {
        "42501": "سحب العميل موافقته على النشر؛ لا يمكن إعادة منحها إلا من حساب العميل نفسه.",
      }),
    );
  let extra = "";
  if (status !== "granted") {
    const r = await retractEventPublicCopies(sb, id);
    if (r.message) extra = ` ${r.message}`;
  }
  expirePublicProjects(); // after the last write: a render in between must not cache the half-changed state
  refresh();
  return ok(`حُدّثت حالة الموافقة.${extra}`);
}

export async function setPublication(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const publish = str(fd, "publish") === "1";
  const featured = fd.get("featured") === "on";
  const orderRaw = str(fd, "featured_order");
  const order = orderRaw ? Number.parseInt(orderRaw, 10) : undefined;
  if (orderRaw && (!Number.isFinite(order) || (order ?? 0) < 0 || (order ?? 0) > 10000)) return fail("ترتيب العرض غير صالح.");
  const sb = await createClient();
  // Events created before the slug left the form may have none: give one from the title before publishing.
  if (publish) {
    const { data: ev } = await sb.from("events").select("title, event_date, public_slug").eq("id", id).maybeSingle();
    if (ev && !ev.public_slug) {
      const { error: slugErr } = await withEventSlug(ev.title, ev.event_date, async (slug) =>
        sb.from("events").update({ public_slug: slug }).eq("id", id).is("public_slug", null).select("id").maybeSingle(),
      );
      if (slugErr) return fail(dbMessage(slugErr, SLUG_TAKEN));
    }
  }
  const { error } = await sb.rpc("set_event_publication", {
    p_event_id: id,
    p_publish: publish,
    p_featured: publish && featured,
    p_featured_order: publish && featured ? order : undefined,
  });
  if (error)
    return fail(
      dbMessage(error, {
        "42501": "لا يمكن النشر بدون موافقة العميل الممنوحة.",
        "22023": "أضف رابطاً عاماً للمناسبة واحفظه قبل النشر.",
      }),
    );
  let extra = "";
  if (!publish) {
    const r = await retractEventPublicCopies(sb, id);
    if (r.message) extra = ` ${r.message}`;
  }
  expirePublicProjects(); // after the last write: a render in between must not cache the half-changed state
  refresh();
  return ok(publish ? "نُشرت المناسبة في صفحة الأعمال." : `أُوقف النشر.${extra}`);
}

export async function cleanupPublic(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { data: ev } = await sb.from("events").select("is_published, publication_consent").eq("id", id).maybeSingle();
  if (ev?.is_published && ev.publication_consent === "granted")
    return fail("المناسبة منشورة حالياً؛ أوقف نشر الصور فرادى من صفحة الوسائط.");
  const r = await retractEventPublicCopies(sb, id);
  if (r.rows) expirePublicProjects();
  refresh();
  return ok(`أُزيلت ${r.rows} نسخة عامة من السجل. ${r.message}`.trim());
}

// ------------------------------------------------------------- staff assignments
export async function assignStaff(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const eventId = uuid(fd, "event_id");
  const staffId = uuid(fd, "staff_id");
  if (!eventId || !staffId) return fail("اختر الشخص.");
  const sb = await createClient();
  const { error } = await sb.from("event_staff_assignments").insert({
    event_id: eventId,
    staff_id: staffId,
    role_label: optStr(fd, "role_label")?.slice(0, 80) ?? null,
    override_reason: optStr(fd, "override_reason")?.slice(0, 500) ?? null,
  });
  if (error) {
    if (error.code === "23P01")
      return fail(
        "تعارض: هذا الشخص مكلّف بمناسبة أخرى في نفس اليوم. إن كان الحجز المزدوج مقصوداً فاكتب سبب التجاوز ثم أعد الإرسال.",
        { conflict: true },
      );
    return fail(dbMessage(error, { "23505": "هذا الشخص مكلّف بهذه المناسبة مسبقاً." }));
  }
  refresh();
  return ok("أُضيف إلى طاقم المناسبة.");
}

export async function unassignStaff(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { error } = await sb.from("event_staff_assignments").delete().eq("id", id);
  if (error) return fail(dbMessage(error));
  refresh();
  return ok("أُزيل من الطاقم.");
}

// ------------------------------------------------------------- equipment assignments
function toIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function assignEquipment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const eventId = uuid(fd, "event_id");
  const equipmentId = uuid(fd, "equipment_id");
  const outAt = toIso(str(fd, "out_at"));
  const returnedAt = toIso(str(fd, "returned_at"));
  if (!eventId || !equipmentId || !outAt) return fail("اختر المعدّة ووقت الاستلام.");
  if (returnedAt && returnedAt <= outAt) return fail("وقت الإرجاع يجب أن يكون بعد وقت الاستلام.");
  const sb = await createClient();
  const { error } = await sb
    .from("equipment_assignments")
    .insert({ event_id: eventId, equipment_id: equipmentId, out_at: outAt, returned_at: returnedAt });
  if (error)
    return fail(
      dbMessage(error, {
        "23P01": "تعارض: هذه المعدّة مُسلّمة لمناسبة أخرى في فترة متداخلة. أرجعها أولاً أو اختر فترة أخرى.",
      }),
    );
  if (!returnedAt) await sb.from("equipment").update({ status: "assigned" }).eq("id", equipmentId).eq("status", "available");
  refresh();
  return ok("سُجّل تسليم المعدّة.");
}

export async function returnEquipment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { data, error } = await sb
    .from("equipment_assignments")
    .update({ returned_at: new Date().toISOString() })
    .eq("id", id)
    .is("returned_at", null)
    .select("equipment_id")
    .maybeSingle();
  if (error) return fail(dbMessage(error, { "23514": "وقت الإرجاع يسبق وقت الاستلام." }));
  if (data) await sb.from("equipment").update({ status: "available" }).eq("id", data.equipment_id).eq("status", "assigned");
  refresh();
  return ok("سُجّل الإرجاع.");
}

export async function removeEquipmentAssignment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { error } = await sb.from("equipment_assignments").delete().eq("id", id);
  if (error) return fail(dbMessage(error));
  refresh();
  return ok("حُذف السجل.");
}

/** Manual run of the storage cleanup queue (owner/admin). */
export async function runStorageCleanup(): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const r = await processStorageCleanup(100);
  refresh();
  const msg = cleanupMessage(r);
  return r.error || r.failed.length ? fail(msg, { failed: r.failed }) : ok(msg);
}
