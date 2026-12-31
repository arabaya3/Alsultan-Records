/** Booking request sent as a WhatsApp message (owner request 2026-12-30): no data is stored on the site. */
export type BookingRequest = {
  name: string;
  eventType: string;
  /** What the customer wrote when they chose «مناسبة أخرى». */
  otherOccasion?: string;
  date: string;
  place: string;
  cameras: string;
  services: string[];
  notes: string;
};

/** One option that includes all of these (owner, 2026-12-31): they are not separate options. */
export const FULL_PACKAGE = "فل بكج";
export const FULL_PACKAGE_INCLUDES = ["تعليلة", "سهرة رجال أو غدا", "حنّة", "تصوير برومو وصالون", "جلسة للعرسان", "طلعة للعرسان"];
/** Reveals a required text field where the customer writes what they want. */
export const OTHER_OCCASION = "مناسبة أخرى";
export const OCCASIONS = [FULL_PACKAGE, OTHER_OCCASION];
export const SERVICES = ["تصوير صور", "فيديو", "بث مباشر", "دي جي صغير", "دي جي كبير"];

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

function occasionText(r: BookingRequest): string {
  const other = clean(r.otherOccasion ?? "", 120);
  if (r.eventType === OTHER_OCCASION && other) return `${OTHER_OCCASION} - ${other}`;
  if (r.eventType === FULL_PACKAGE) return `${FULL_PACKAGE} (يتضمن: ${FULL_PACKAGE_INCLUDES.join("، ")})`;
  return clean(r.eventType, 40);
}

/** The WhatsApp text, one line per filled field, in the order the studio asked for. */
export function bookingMessage(r: BookingRequest): string {
  const lines = [
    "مرحباً، بدي أحجز مناسبة مع ستوديو وتسجيلات السلطان:",
    r.name && `الاسم: ${clean(r.name, 80)}`,
    r.eventType && `نوع المناسبة: ${occasionText(r)}`,
    r.date && `الموعد: ${r.date}`,
    r.place && `المكان: ${clean(r.place, 120)}`,
    r.cameras && `عدد الكاميرات: ${clean(r.cameras, 2)}`,
    r.services.length ? `الخدمات: ${r.services.map((s) => clean(s, 30)).join("، ")}` : "",
    r.notes && `ملاحظات: ${clean(r.notes, 500)}`,
  ];
  return lines.filter(Boolean).join("\n");
}
