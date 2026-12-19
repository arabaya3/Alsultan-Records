import { describe, expect, it } from "vitest";
import { guessCategory, sourceLabelFor } from "./autofill";

// Category titles as the studio uses them; album titles are invented, with no real names.
const CATS = [
  { id: "wed", title: "حفلات الزفاف" },
  { id: "bath", title: "حمّام وزينة العريس" },
  { id: "zaffe", title: "الزفّة واستقبال العريس" },
  { id: "night", title: "سهرات وتعاليل" },
  { id: "dabke", title: "الدبكة والحداية" },
];

describe("guessCategory", () => {
  it("matches a wedding party by its words", () => {
    expect(guessCategory("حفل زفاف العريس فلان - 2026", CATS)).toBe("wed");
  });
  it("matches the groom's bath", () => {
    expect(guessCategory("حمّام وزينة العريس فلان | 2026", CATS)).toBe("bath");
  });
  it("matches an evening", () => {
    expect(guessCategory("سهرة العريس فلان", CATS)).toBe("night");
  });
  it("leaves it empty when nothing matches", () => {
    expect(guessCategory("جلسة تصوير", CATS)).toBe("");
    expect(guessCategory("", CATS)).toBe("");
  });
  it("leaves it empty on a tie («العريس» alone is in two categories)", () => {
    expect(guessCategory("العريس فلان", CATS)).toBe("");
  });
});

describe("sourceLabelFor", () => {
  it("names a known platform, then the studio", () => {
    expect(sourceLabelFor("https://www.facebook.com/x/posts/1")).toBe("فيسبوك — ستوديو وتسجيلات السلطان");
    expect(sourceLabelFor("https://youtu.be/abc")).toBe("يوتيوب — ستوديو وتسجيلات السلطان");
    expect(sourceLabelFor("https://www.instagram.com/p/1")).toBe("إنستغرام — ستوديو وتسجيلات السلطان");
  });
  it("is the studio name for no link or another site", () => {
    expect(sourceLabelFor("")).toBe("ستوديو وتسجيلات السلطان");
    expect(sourceLabelFor("https://example.com/a")).toBe("ستوديو وتسجيلات السلطان");
    expect(sourceLabelFor("https://notfacebook.com/a")).toBe("ستوديو وتسجيلات السلطان");
  });
});
