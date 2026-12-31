import { describe, expect, it } from "vitest";
import { bookingMessage, FULL_PACKAGE_INCLUDES, OCCASIONS, SERVICES } from "./booking-message";

describe("bookingMessage", () => {
  it("offers the studio's occasions and services, in its order (owner, 2026-12-30)", () => {
    expect(OCCASIONS).toEqual(["فل بكج", "مناسبة أخرى"]);
    expect(FULL_PACKAGE_INCLUDES).toEqual(["تعليلة", "سهرة رجال أو غدا", "حنّة", "تصوير برومو وصالون", "جلسة للعرسان", "طلعة للعرسان"]);
    expect(SERVICES).toEqual(["تصوير صور", "فيديو", "بث مباشر", "دي جي صغير", "دي جي كبير"]);
  });
  it("lists the filled fields in order and skips empty ones", () => {
    const text = bookingMessage({ name: " سامر  ", eventType: "فل بكج", date: "2027-06-10", place: "البلدة - القاعة", cameras: "2", services: ["فيديو", "دي جي كبير"], notes: "" });
    expect(text.split("\n")).toEqual([
      "مرحباً، بدي أحجز مناسبة مع ستوديو وتسجيلات السلطان:",
      "الاسم: سامر",
      "نوع المناسبة: فل بكج (يتضمن: تعليلة، سهرة رجال أو غدا، حنّة، تصوير برومو وصالون، جلسة للعرسان، طلعة للعرسان)",
      "الموعد: 2027-06-10",
      "المكان: البلدة - القاعة",
      "عدد الكاميرات: 2",
      "الخدمات: فيديو، دي جي كبير",
    ]);
  });
  it("writes the customer's own occasion when they chose «مناسبة أخرى»", () => {
    const text = bookingMessage({ name: "", eventType: "مناسبة أخرى", otherOccasion: "  تخرج  جامعة ", date: "2027-01-02", place: "", cameras: "", services: [], notes: "" });
    expect(text.split("\n")[1]).toBe("نوع المناسبة: مناسبة أخرى - تخرج جامعة");
  });
  it("caps long notes", () => {
    const text = bookingMessage({ name: "", eventType: "", date: "", place: "", cameras: "", services: [], notes: "x".repeat(900) });
    expect(text.split("\n")[1]).toHaveLength("ملاحظات: ".length + 500);
  });
});
