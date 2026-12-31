"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { dbMessage, fail, FORBIDDEN, ok, str, uuid, type ActionResult } from "@/features/admin/result";
import { baseStatusSchema, listKeySchema, moveRow, optionLabelSchema, statusValue, type OptionRow } from "./lists";

const COLS = "id, list_key, value, label, grp, sort, active, base_status";
const DUP = { "23505": "هذا الاسم موجود في القائمة (قد يكون مخفياً: أظهره من الإعدادات)." };

/**
 * Adds a row to a list (admin only; RLS app.is_admin() is the authority). Used by the settings page and by the
 * inline «+ إضافة …» in the forms. Returns the new option so the form can select it.
 * value = the label at creation (it is what events/customers store); a status also needs its base stage.
 */
export async function addOption(listKeyRaw: string, labelRaw: string, baseRaw?: string): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const key = listKeySchema.safeParse(listKeyRaw);
  const label = optionLabelSchema.safeParse(labelRaw);
  if (!key.success) return fail("قائمة غير معروفة.");
  if (!label.success) return fail(label.error.issues[0]?.message ?? "اكتب الاسم.");
  let base: OptionRow["base_status"] = null;
  if (key.data === "event_status") {
    const b = baseStatusSchema.safeParse(baseRaw || "planned");
    if (!b.success) return fail("اختر المرحلة التي تتبعها الحالة.");
    base = b.data;
  }
  const sb = await createClient();
  const { data: last } = await sb.from("option_lists").select("sort").eq("list_key", key.data).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await sb
    .from("option_lists")
    .insert({ list_key: key.data, value: label.data, label: label.data, sort: (last?.sort ?? 0) + 10, base_status: base })
    .select(COLS)
    .single();
  if (error || !data) return fail(dbMessage(error, DUP));
  refresh();
  return ok("أُضيف.", { value: key.data === "event_status" ? statusValue(data) : data.value, label: data.label, id: data.id });
}

export async function addOptionForm(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return addOption(str(fd, "list_key"), str(fd, "label"), str(fd, "base_status"));
}

export async function renameOption(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  const label = optionLabelSchema.safeParse(str(fd, "label"));
  if (!id) return fail("طلب غير صالح.");
  if (!label.success) return fail(label.error.issues[0]?.message ?? "اكتب الاسم.");
  const sb = await createClient();
  const { error } = await sb.from("option_lists").update({ label: label.data }).eq("id", id);
  if (error) return fail(dbMessage(error, DUP));
  refresh();
  return ok("حُفظ الاسم.");
}

/** «حذف» hides the row (active = false); events that use it keep their value and still show it. «إظهار» brings it back. */
export async function setOptionActive(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  if (!id) return fail("طلب غير صالح.");
  const active = str(fd, "active") === "1";
  const sb = await createClient();
  const { error } = await sb.from("option_lists").update({ active }).eq("id", id);
  if (error) return fail(dbMessage(error));
  refresh();
  return ok(active ? "أُعيد إلى القائمة." : "حُذف من القائمة. المناسبات التي تستخدمه تبقى كما هي.");
}

export async function moveOption(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = uuid(fd, "id");
  const dir = str(fd, "dir") === "up" ? "up" : "down";
  if (!id) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { data: row } = await sb.from("option_lists").select("list_key").eq("id", id).maybeSingle();
  if (!row) return fail("السجل غير موجود.");
  const { data: rows, error: e1 } = await sb.from("option_lists").select(COLS).eq("list_key", row.list_key);
  if (e1 || !rows) return fail(dbMessage(e1));
  const changes = moveRow(rows, id, dir);
  if (!changes) return ok("");
  for (const c of changes) {
    const { error } = await sb.from("option_lists").update({ sort: c.sort }).eq("id", c.id);
    if (error) return fail(dbMessage(error));
  }
  refresh();
  return ok("حُفظ الترتيب.");
}
