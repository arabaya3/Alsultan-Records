/**
 * Customers search by event date (owner request 2026-12-31): the one search box also accepts a date
 * (2026-12-31, 31/12/2026, 31-12-2026, 31.12.2026) or a month (12/2026, 2026-12). Returns an inclusive
 * YYYY-MM-DD range, or null when the query is not a date. Pure: no I/O, so it is unit-tested.
 */
export type DayRange = { from: string; to: string };

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const validYear = (y: number) => y >= 1900 && y <= 2200;

function day(y: number, m: number, d: number): DayRange | null {
  if (!validYear(y)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  const s = iso(y, m, d);
  return { from: s, to: s };
}

function month(y: number, m: number): DayRange | null {
  if (!validYear(y) || m < 1 || m > 12) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: iso(y, m, 1), to: iso(y, m, last) };
}

export function parseSearchDate(raw: string | undefined | null): DayRange | null {
  const s = (raw ?? "").trim().replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return day(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return day(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return month(+m[2], +m[1]);
  m = /^(\d{4})[-/.](\d{1,2})$/.exec(s);
  if (m) return month(+m[1], +m[2]);
  return null;
}
