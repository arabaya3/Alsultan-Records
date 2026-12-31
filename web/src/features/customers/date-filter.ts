/**
 * Customers list date filter (owner request 2026-12-31): «تاريخ المناسبة» (any of the customer's events falls in the
 * range) or «تاريخ الإضافة» (customer created in the range). URL params: by=event|created, from, to (YYYY-MM-DD).
 * Pure: no I/O, so it is unit-tested.
 */
export type DateBy = "event" | "created";
export type CustomerDateFilter = { by: DateBy; from: string; to: string };

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day in YYYY-MM-DD form, or "" (rejects 2026-02-30, free text, PostgREST syntax). */
export function cleanDay(v: string | undefined | null): string {
  const s = (v ?? "").trim();
  const m = ISO_DAY.exec(s);
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2200) return "";
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? s : "";
}

/** The day after `day` (YYYY-MM-DD), for an exclusive upper bound on timestamps. */
export function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function parseCustomerDateFilter(raw: { by?: string; from?: string; to?: string }): CustomerDateFilter {
  const by: DateBy = raw.by === "created" ? "created" : "event";
  let from = cleanDay(raw.from);
  let to = cleanDay(raw.to);
  if (from && to && from > to) [from, to] = [to, from];
  return { by, from, to };
}

export const hasDateFilter = (f: CustomerDateFilter) => Boolean(f.from || f.to);

/** URL params to carry through search, pagination and the filter form (empty when no range is set). */
export function dateFilterParams(f: CustomerDateFilter): Record<string, string> {
  if (!hasDateFilter(f)) return {};
  return { by: f.by, ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) };
}
