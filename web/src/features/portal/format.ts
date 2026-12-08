/** Arabic labels and formatters for portal UI (safe on client and server). */
export const EVENT_STATUS: Record<string, string> = {
  planned: "قيد التحضير",
  shooting: "التصوير",
  editing: "المونتاج والتحرير",
  delivered: "تم التسليم",
  archived: "مؤرشفة",
};
export const EVENT_STEPS = ["planned", "shooting", "editing", "delivered"] as const;

export const DELIVERABLE_STATUS: Record<string, string> = {
  in_progress: "قيد العمل",
  review: "بانتظار مراجعتك",
  revision_requested: "طلبت تعديلات",
  approved: "معتمد",
  delivered: "تم التسليم",
};
export const DELIVERABLE_KIND: Record<string, string> = {
  gallery: "معرض الصور",
  video: "فيلم",
  album: "ألبوم",
  files: "ملفات",
};
export const QUOTE_STATUS: Record<string, string> = {
  sent: "بانتظار موافقتك",
  accepted: "مقبول",
  rejected: "مرفوض",
  expired: "منتهي الصلاحية",
  draft: "مسودة",
};
export const CONTRACT_STATUS: Record<string, string> = {
  sent: "بانتظار اعتمادك",
  approved: "معتمد",
  void: "ملغى",
  draft: "مسودة",
};

const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];

/** «12,500 شيكل» (Latin digits, design handoff); other currencies keep their code. */
export function money(minor: number | null | undefined, currency = "ILS") {
  const v = (minor ?? 0) / 100;
  const n = v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const c = currency.trim().toUpperCase() || "ILS";
  return c === "ILS" ? `${n} شيكل` : `${n} ${c}`;
}

/** «30 تشرين الثاني 2026» (or «تشرين الثاني 2026» without the day), Latin digits, Hebron day. */
export function dateAr(iso: string | null | undefined, withDay = true) {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return null;
  const [y, m, day] = d.toLocaleDateString("en-CA", { timeZone: "Asia/Hebron" }).split("-").map(Number);
  return withDay ? `${day} ${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${y}`;
}

export function timecode(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
