import { describe, expect, it } from "vitest";
import { firstName, reviewSchema } from "./schema";

describe("public review form", () => {
  it("keeps only the first name", () => {
    expect(firstName("  سامر   أحمد الخطيب ")).toBe("سامر");
    expect(reviewSchema.parse({ name: "سامر أحمد", occasion: "", rating: "5", body: " كل الشكر للسلطان " })).toEqual({
      name: "سامر",
      occasion: null,
      rating: 5,
      body: "كل الشكر للسلطان",
    });
  });
  it("keeps the occasion on one line", () => {
    expect(reviewSchema.parse({ name: "رنا", occasion: "  عرس \n أخي ", rating: 4, body: "تصوير رائع" }).occasion).toBe("عرس أخي");
  });
  it("refuses a missing name, a rating outside 1–5 and a too-short opinion", () => {
    const r = reviewSchema.safeParse({ name: " ", occasion: "", rating: "0", body: "حلو" });
    expect(r.success).toBe(false);
    const paths = r.success ? [] : r.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["name", "rating", "body"]));
  });
  it("caps long text", () => {
    expect(reviewSchema.safeParse({ name: "سامر", occasion: "x".repeat(61), rating: 5, body: "تصوير رائع" }).success).toBe(false);
    expect(reviewSchema.safeParse({ name: "سامر", occasion: "", rating: 5, body: "x".repeat(1001) }).success).toBe(false);
  });
});
