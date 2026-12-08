const TZ = "Asia/Jerusalem";

export function fmtDate(v: string | null | undefined): string {
  if (!v) return "—";
  const d = v.length === 10 ? new Date(v + "T12:00:00Z") : new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  // «30 تشرين الثاني 2026» everywhere in the dashboard (design handoff), the day as seen in Palestine.
  return fmtDayLong(d.toLocaleDateString("en-CA", { timeZone: TZ }));
}
export function fmtDateTime(v: string | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
}
export function fmtBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
export function fmtTimecode(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
/** Today's date (YYYY-MM-DD) in the studio's timezone. */
export function todayISO(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}
/** ISO timestamp `days` from now (request-time helper for server queries). */
export function isoInDays(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString();
}

/** Levantine month names used across the dashboard (design handoff: «30 تشرين الثاني 2026», Latin digits). */
export const MONTHS_AR = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"] as const;
const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] as const;

/** «30 تشرين الثاني 2026» from an ISO date (YYYY-MM-DD…); «—» when missing. With weekday: «الاثنين 30 تشرين الثاني 2026». */
export function fmtDayLong(v: string | null | undefined, withWeekday = false): string {
  if (!v) return "—";
  const [y, m, d] = v.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "—";
  const wd = WEEKDAYS_AR[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${withWeekday ? `${wd} ` : ""}${d} ${MONTHS_AR[m - 1]} ${y}`;
}
