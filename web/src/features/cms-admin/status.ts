import type { Tone } from "@/features/admin/ui";

export type Dated = { starts_on: string | null; ends_on: string | null };
export type ScheduleState = "active" | "scheduled" | "expired";

/** Same rule as the DB: inclusive dates, compared to Hebron today (yyyy-mm-dd strings sort lexically). */
export function scheduleState(r: Dated, today: string): ScheduleState {
  if (r.starts_on && r.starts_on > today) return "scheduled";
  if (r.ends_on && r.ends_on < today) return "expired";
  return "active";
}

export function visibleBadge(r: Dated & { is_visible: boolean }, today: string): { label: string; tone: Tone } {
  if (!r.is_visible) return { label: "مخفي", tone: "neutral" };
  const s = scheduleState(r, today);
  if (s === "scheduled") return { label: "مجدول", tone: "gold" };
  if (s === "expired") return { label: "منتهي", tone: "danger" };
  return { label: "ظاهر الآن", tone: "success" };
}

export type PackageStatus = "draft" | "published" | "hidden";
export function packageBadge(p: { status: PackageStatus }): { label: string; tone: Tone; key: PackageStatus } {
  if (p.status === "published") return { label: "منشور", tone: "success", key: "published" };
  if (p.status === "hidden") return { label: "مخفي", tone: "neutral", key: "hidden" };
  return { label: "مسودة · لا يراها الزوار", tone: "gold", key: "draft" };
}
