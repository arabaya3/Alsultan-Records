/**
 * The one status the admin sees for an album's face grouping (pure). Derived from the queue and the groups, so it
 * can never disagree with them.
 */
export type PeopleStatus = "off" | "waiting" | "analysing" | "review" | "ready" | "failed";

export type PeopleCounts = {
  /** photo_albums.people_grouping */
  grouping: boolean;
  /** scans by state; `failed` = no automatic retry left (attempts ≥ 3), `retrying` = failed but will be retried */
  pending: number;
  processing: number;
  done: number;
  failed: number;
  retrying: number;
  /** groups the studio has not reviewed yet (status = draft) */
  drafts: number;
  /** all groups */
  people: number;
};

export const FACE_SCAN_MAX_ATTEMPTS = 3;

export function peopleStatus(c: PeopleCounts): PeopleStatus {
  const open = c.pending + c.retrying;
  const scanned = c.done + c.failed;
  if (!c.grouping && c.people === 0 && open + c.processing + scanned === 0) return "off";
  if (c.grouping && (c.processing > 0 || (open > 0 && scanned > 0))) return "analysing";
  if (c.grouping && open > 0) return "waiting";
  // nothing could be analysed at all: that is a failure to show, not an album without faces
  if (c.failed > 0 && c.done === 0) return "failed";
  if (c.drafts > 0) return "review";
  return "ready";
}

export const PEOPLE_STATUS_LABEL: Record<PeopleStatus, string> = {
  off: "غير مفعّل",
  waiting: "بانتظار التحليل",
  analysing: "جارٍ التحليل",
  review: "بحاجة للمراجعة",
  ready: "جاهز",
  failed: "فشل",
};

export const PEOPLE_STATUS_TONE: Record<PeopleStatus, "neutral" | "gold" | "success" | "danger"> = {
  off: "neutral",
  waiting: "neutral",
  analysing: "gold",
  review: "gold",
  ready: "success",
  failed: "danger",
};

/** Scan rows → counts. */
export function countScans(rows: { status: string; attempts: number }[]): Pick<PeopleCounts, "pending" | "processing" | "done" | "failed" | "retrying"> {
  const c = { pending: 0, processing: 0, done: 0, failed: 0, retrying: 0 };
  for (const r of rows) {
    if (r.status === "pending") c.pending++;
    else if (r.status === "processing") c.processing++;
    else if (r.status === "done") c.done++;
    else if (r.status === "failed") {
      if (r.attempts >= FACE_SCAN_MAX_ATTEMPTS) c.failed++;
      else c.retrying++;
    }
  }
  return c;
}

/** Shown to the admin instead of the raw worker message. */
export function scanErrorText(e: string | null | undefined): string {
  if (!e) return "تعذّر التحليل";
  if (/face model could not be loaded/i.test(e)) return "تعذّر تشغيل نموذج الوجوه على الخادم";
  if (/display copy not found/i.test(e)) return "نسخة العرض غير موجودة";
  if (/could not be decoded/i.test(e)) return "تعذّرت قراءة الصورة";
  if (/timed out/i.test(e)) return "انتهت مهلة التحليل";
  return "تعذّر التحليل";
}
