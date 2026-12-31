import { describe, expect, it } from "vitest";
import { autoSlug, slugFromTitle, slugWithSuffix } from "./slug";

describe("slugFromTitle", () => {
  it("transliterates Arabic titles into a valid slug", () => {
    expect(slugFromTitle("حفل زفاف 2026")).toBe("hfl-zfaf-2026");
    expect(slugFromTitle("أعراس")).toBe("aaras");
    expect(slugFromTitle("خطوبة ٢٠٢٧")).toBe("khtwbh-2027");
  });
  it("Latin titles: lowercase words joined with single hyphens", () => {
    expect(slugFromTitle("Wedding  Photos — Jenin!")).toBe("wedding-photos-jenin");
  });
  it("matches the album/category slug pattern and respects the length limit", () => {
    const s = slugFromTitle("حفل زفاف العريس داود جهاد نعيرات ميثلون ٢٠٢٦ تصوير كامل للسهرة والحفلة", 60);
    expect(s).toMatch(/^[a-z0-9][a-z0-9-]{1,59}$/);
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.endsWith("-")).toBe(false);
  });
  it("empty or symbol-only titles give an empty suggestion (the admin types one)", () => {
    expect(slugFromTitle("")).toBe("");
    expect(slugFromTitle("!!!")).toBe("");
  });
});

describe("autoSlug / slugWithSuffix", () => {
  const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  it("uses the title, else <prefix>-<date>", () => {
    expect(autoSlug("حفل زفاف 2026", "event")).toBe("hfl-zfaf-2026");
    expect(autoSlug("!!!", "album", "2026-12-30")).toBe("album-2026-12-30");
    expect(autoSlug("", "event", null)).toMatch(/^event-[a-z0-9]{5}$/);
  });
  it("adds a short valid suffix for a retry after a duplicate", () => {
    const s = slugWithSuffix("hfl-zfaf-2026");
    expect(s).toMatch(/^hfl-zfaf-2026-[a-z0-9]{5}$/);
    expect(slugWithSuffix("a".repeat(120)).length).toBeLessThanOrEqual(59);
    expect(SLUG.test(slugWithSuffix("x".repeat(52) + "-y"))).toBe(true);
  });
});
