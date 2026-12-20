import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { makeVariants, secretMatches, sha256Hex, variantPaths, VARIANTS } from "./core";

describe("photo-processing core", () => {
  it("compares secrets in constant time and rejects weak/missing config", () => {
    expect(secretMatches("a".repeat(32), "a".repeat(32))).toBe(true);
    expect(secretMatches("b".repeat(32), "a".repeat(32))).toBe(false);
    expect(secretMatches("short", "short")).toBe(false);
    expect(secretMatches(null, "a".repeat(32))).toBe(false);
    expect(secretMatches("x".repeat(32), undefined)).toBe(false);
  });
  it("keeps the exact variant recipe", () => {
    expect(VARIANTS).toEqual({ thumb: { size: 720, quality: 82 }, display: { size: 3200, quality: 90 } });
    expect(variantPaths("albums/a/p/original.jpg")).toEqual({ thumb: "albums/a/p/thumb.webp", display: "albums/a/p/display.webp" });
  });
  it("makes fit-inside webp variants without enlarging", async () => {
    const src = await sharp({ create: { width: 4000, height: 2000, channels: 3, background: "#c90" } }).jpeg().toBuffer();
    const v = await makeVariants(src);
    expect([v.width, v.height]).toEqual([4000, 2000]);
    const t = await sharp(v.thumb).metadata();
    const d = await sharp(v.display).metadata();
    expect([t.format, t.width, t.height]).toEqual(["webp", 720, 360]);
    expect([d.width, d.height]).toEqual([3200, 1600]);
    expect(sha256Hex(src)).toMatch(/^[0-9a-f]{64}$/);
  });
});
