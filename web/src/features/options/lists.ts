import { z } from "zod";
import { Constants, type Database } from "@/types/database";
import { EVENT_STATUS, EVENT_TYPES } from "@/features/admin/labels";

/** The admin's editable pick lists (migration 0062, table public.option_lists). Pure helpers, safe on client and server. */
export const LIST_KEYS = ["city", "event_type", "event_status", "equipment"] as const;
export type ListKey = (typeof LIST_KEYS)[number];
export type EventStatus = Database["public"]["Enums"]["event_status"];
export const BASE_STATUSES = Constants.public.Enums.event_status;

export type OptionRow = {
  id: string;
  list_key: string;
  value: string;
  label: string;
  grp: string | null;
  sort: number;
  active: boolean;
  base_status: EventStatus | null;
};
export type SelectOption = { value: string; label: string; grp?: string | null };

export const LIST_META: Record<ListKey, { title: string; add: string; noun: string }> = {
  city: { title: "المدن والقرى", add: "+ إضافة مدينة…", noun: "المدينة" },
  event_type: { title: "أنواع المناسبات", add: "+ إضافة نوع…", noun: "النوع" },
  event_status: { title: "حالات المناسبات", add: "+ إضافة حالة…", noun: "الحالة" },
  equipment: { title: "المعدات", add: "+ إضافة معدّة…", noun: "المعدّة" },
};

export const optionLabelSchema = z
  .string()
  .trim()
  .min(1, "اكتب الاسم.")
  .max(120, "الاسم طويل جداً.")
  .refine((s) => !/[\u0000-\u001f]/.test(s), "الاسم غير صالح.");
export const listKeySchema = z.enum(LIST_KEYS);
export const baseStatusSchema = z.enum(BASE_STATUSES);

/** Used when the table cannot be read (e.g. the migration is not applied yet): the lists the app always had. */
export function fallbackRows(key: ListKey): OptionRow[] {
  const mk = (value: string, label: string, i: number, base: EventStatus | null = null): OptionRow => ({
    id: `fallback-${key}-${value}`,
    list_key: key,
    value,
    label,
    grp: null,
    sort: i * 10,
    active: true,
    base_status: base,
  });
  if (key === "event_type") return Object.entries(EVENT_TYPES).map(([v, l], i) => mk(v, l, i));
  if (key === "event_status") return BASE_STATUSES.map((s, i) => mk(s, EVENT_STATUS[s], i, s));
  return [];
}

export function sortRows(rows: OptionRow[]): OptionRow[] {
  return [...rows].sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, "ar"));
}

/** Active rows in order, plus the current value even when it is hidden or was never in the list (it must stay selectable). */
export function selectOptions(rows: OptionRow[], current?: string | null): SelectOption[] {
  const out = sortRows(rows.filter((r) => r.active)).map((r) => ({ value: r.value, label: r.label, grp: r.grp }));
  if (current && !out.some((o) => o.value === current)) {
    const row = rows.find((r) => r.value === current);
    out.push({ value: current, label: row?.label ?? current, grp: null });
  }
  return out;
}

/** The label shown for a stored value: the list's (renamed) label, else the old fixed label, else the value itself. */
export function optionLabel(rows: OptionRow[], value: string | null | undefined): string {
  if (!value) return "—";
  return rows.find((r) => r.value === value)?.label ?? EVENT_TYPES[value] ?? value;
}

// ---------------------------------------------------------------- status
/** The select's value for a status row: a base stage is its enum value, a custom status is "opt:<id>". */
export function statusValue(row: OptionRow): string {
  return row.value === row.base_status ? row.value : `opt:${row.id}`;
}

export function statusSelectOptions(rows: OptionRow[], current?: { status: EventStatus; status_option_id: string | null }): SelectOption[] {
  const out = sortRows(rows.filter((r) => r.active && r.base_status)).map((r) => ({ value: statusValue(r), label: r.label }));
  const cur = current ? currentStatusValue(current) : null;
  if (cur && !out.some((o) => o.value === cur)) out.push({ value: cur, label: statusLabel(rows, current!) });
  return out;
}

export function currentStatusValue(e: { status: EventStatus; status_option_id: string | null }): string {
  return e.status_option_id ? `opt:${e.status_option_id}` : e.status;
}

export function statusLabel(rows: OptionRow[], e: { status: EventStatus; status_option_id?: string | null }): string {
  if (e.status_option_id) {
    const row = rows.find((r) => r.id === e.status_option_id);
    if (row) return row.label;
  }
  return rows.find((r) => r.value === e.status && r.base_status === e.status)?.label ?? EVENT_STATUS[e.status] ?? e.status;
}

/** Form value -> what is stored. All workflow logic keeps reading `status` (the base stage). */
export function resolveStatus(formValue: string, rows: OptionRow[]): { status: EventStatus; status_option_id: string | null } | null {
  const base = baseStatusSchema.safeParse(formValue);
  if (base.success) return { status: base.data, status_option_id: null };
  if (!formValue.startsWith("opt:")) return null;
  const id = formValue.slice(4);
  const row = rows.find((r) => r.id === id && r.list_key === "event_status");
  if (!row?.base_status) return null;
  if (row.value === row.base_status) return { status: row.base_status, status_option_id: null };
  return { status: row.base_status, status_option_id: row.id };
}

// ---------------------------------------------------------------- equipment
export type EquipmentPick = { label: string; qty: number };
export const MAX_QTY = 9;
const SEP = "، ";

export function formatEquipment(items: EquipmentPick[]): string | null {
  const parts = items.filter((i) => i.label.trim() && i.qty >= 1).map((i) => `${i.label.trim()} ×${Math.min(MAX_QTY, Math.floor(i.qty))}`);
  return parts.length ? parts.join(SEP) : null;
}

/**
 * Reads text written by formatEquipment back into picks. Returns null when the text was not written by the picker
 * (old free text such as «كاميرتا فيديو وكاميرا صور»): the form then shows it unchanged and keeps it.
 */
export function parseEquipment(text: string | null | undefined): EquipmentPick[] | null {
  const t = (text ?? "").trim();
  if (!t) return [];
  const out: EquipmentPick[] = [];
  for (const part of t.split(/\s*،\s*/)) {
    const m = /^(.+?) ×([1-9])$/.exec(part.trim());
    if (!m) return null;
    out.push({ label: m[1].trim(), qty: Number(m[2]) });
  }
  return out;
}

/** Reorder helper for the settings page: moves `id` past its neighbour. Returns the sort numbers to write. */
export function moveRow(rows: OptionRow[], id: string, dir: "up" | "down"): { id: string; sort: number }[] | null {
  const list = sortRows(rows);
  const i = list.findIndex((r) => r.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return null;
  // Distinct numbers: swap the two (two writes, even in the long city list).
  if (list[i].sort !== list[j].sort) return [{ id: list[i].id, sort: list[j].sort }, { id: list[j].id, sort: list[i].sort }];
  [list[i], list[j]] = [list[j], list[i]];
  // Equal numbers: renumber; only the rows whose number changes are written.
  return list.map((r, k) => ({ id: r.id, sort: (k + 1) * 10, old: r.sort })).filter((n) => n.sort !== n.old).map(({ id, sort }) => ({ id, sort }));
}
