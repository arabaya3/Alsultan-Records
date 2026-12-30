/** Booking request sent as a WhatsApp message (owner request 2026-12-30): no data is stored on the site. */
export type BookingRequest = {
  name: string;
  eventType: string;
  date: string;
  place: string;
  hours: string;
  cameras: string;
  services: string[];
  notes: string;
};

export const OCCASIONS = ["عرس", "سهرة أو تعليلة", "حمّام وزينة العريس", "حنّة", "خطوبة", "تخرّج", "غير ذلك"];
export const SERVICES = ["تصوير صور", "فيديو", "بث مباشر", "DJ"];

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

/** The WhatsApp text, one line per filled field, in the order the studio asked for. */
export function bookingMessage(r: BookingRequest): string {
  const lines = [
    "مرحباً، بدي أحجز مناسبة مع ستوديو وتسجيلات السلطان:",
    r.name && `الاسم: ${clean(r.name, 80)}`,
    r.eventType && `نوع المناسبة: ${clean(r.eventType, 40)}`,
    r.date && `الموعد: ${r.date}`,
    r.place && `المكان: ${clean(r.place, 120)}`,
    r.hours && `عدد الساعات: ${clean(r.hours, 4)}`,
    r.cameras && `عدد الكاميرات: ${clean(r.cameras, 2)}`,
    r.services.length ? `الخدمات: ${r.services.map((s) => clean(s, 30)).join("، ")}` : "",
    r.notes && `ملاحظات: ${clean(r.notes, 500)}`,
  ];
  return lines.filter(Boolean).join("\n");
}
