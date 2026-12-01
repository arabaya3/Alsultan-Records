import { describe, expect, it } from "vitest";
import { arNum, cleanVideoTitle, durationLabel } from "./labels";

describe("durationLabel", () => {
  it("minutes under an hour, hours + minutes from an hour on (Latin digits, redesign v2)", () => {
    expect(durationLabel(545)).toBe("9 د");
    expect(durationLabel(59 * 60)).toBe("59 د");
    expect(durationLabel(3600)).toBe("1 س");
    expect(durationLabel(75 * 60)).toBe("1 س 15 د");
    expect(durationLabel(2 * 3600 + 5 * 60 + 20)).toBe("2 س 5 د");
    expect(durationLabel(10)).toBe("1 د");
    expect(durationLabel(0)).toBeNull();
    expect(durationLabel(null)).toBeNull();
  });
  it("arNum is the single digits helper", () => {
    expect(arNum(2027)).toBe("2027");
  });
});

describe("cleanVideoTitle (display only)", () => {
  it("removes trailing and doubled separators from real YouTube titles", () => {
    expect(cleanVideoTitle("استقبال العريس أحمد رشدي قلالوة | تعليلة العريس 2026 | الجديدة | ")).toBe("استقبال العريس أحمد رشدي قلالوة | تعليلة العريس 2026 | الجديدة");
    expect(cleanVideoTitle("سهرة | | ميثلون")).toBe("سهرة | ميثلون");
    expect(cleanVideoTitle("حفل زفاف - ميثلون - 2026 -")).toBe("حفل زفاف - ميثلون - 2026");
  });
  it("keeps a normal title and its numbers untouched", () => {
    const t = "حفل زفاف العريس داود جهاد نعيرات - ميثلون - 2026";
    expect(cleanVideoTitle(t)).toBe(t);
    expect(cleanVideoTitle("سهرة العريس احمد ماجد نعيرات 🎤 ميثلون 🔥 2026")).toBe("سهرة العريس احمد ماجد نعيرات 🎤 ميثلون 🔥 2026");
  });
});
