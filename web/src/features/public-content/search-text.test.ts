import { describe, expect, it } from "vitest";
import { matchesSearch, normalizeSearch } from "./search-text";

describe("album search text", () => {
  it("ignores hamza forms, ta marbuta, alef maqsura and diacritics", () => {
    expect(normalizeSearch("أحمد إبراهيم خطوبة مُصطفى")).toBe("احمد ابراهيم خطوبه مصطفي");
  });
  it("finds every word in any order", () => {
    const t = "حفل زفاف العريس سامر - البلدة - 2025";
    expect(matchesSearch(t, "2025 سامر")).toBe(true);
    expect(matchesSearch(t, "زفاف خليل")).toBe(false);
    expect(matchesSearch(t, "  ")).toBe(true);
  });
});
