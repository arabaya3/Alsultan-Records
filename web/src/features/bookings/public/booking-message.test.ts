import { describe, expect, it } from "vitest";
import { bookingMessage } from "./booking-message";

describe("bookingMessage", () => {
  it("lists the filled fields in order and skips empty ones", () => {
    const text = bookingMessage({ name: " سامر  ", eventType: "عرس", date: "2027-06-10", place: "البلدة - القاعة", hours: "5", cameras: "2", services: ["فيديو", "DJ"], notes: "" });
    expect(text.split("\n")).toEqual([
      "مرحباً، بدي أحجز مناسبة مع ستوديو وتسجيلات السلطان:",
      "الاسم: سامر",
      "نوع المناسبة: عرس",
      "الموعد: 2027-06-10",
      "المكان: البلدة - القاعة",
      "عدد الساعات: 5",
      "عدد الكاميرات: 2",
      "الخدمات: فيديو، DJ",
    ]);
  });
  it("caps long notes", () => {
    const text = bookingMessage({ name: "", eventType: "", date: "", place: "", hours: "", cameras: "", services: [], notes: "x".repeat(900) });
    expect(text.split("\n")[1]).toHaveLength("ملاحظات: ".length + 500);
  });
});
