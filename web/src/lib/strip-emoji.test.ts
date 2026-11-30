import { describe, expect, it } from "vitest";
import { stripEmoji } from "./strip-emoji";

describe("stripEmoji", () => {
  it("removes emoji from names and tidies spaces", () => {
    expect(stripEmoji("💎 الباقة الماسية الملكية")).toBe("الباقة الماسية الملكية");
    expect(stripEmoji("الباقة الفضية 🥈")).toBe("الباقة الفضية");
    expect(stripEmoji("عرض ✨🔥 خاص 🤍")).toBe("عرض خاص");
  });
  it("keeps Arabic, Latin, digits and punctuation", () => {
    expect(stripEmoji("حفل زفاف - ميثلون - 2026 | DJ")).toBe("حفل زفاف - ميثلون - 2026 | DJ");
  });
});
