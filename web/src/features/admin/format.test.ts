import { describe, expect, it } from "vitest";
import { fmtDayLong } from "./format";

describe("fmtDayLong", () => {
  it("writes the day, the Levantine month and the year with Latin digits", () => {
    expect(fmtDayLong("2026-11-30")).toBe("30 تشرين الثاني 2026");
    expect(fmtDayLong("2027-01-05T10:00:00Z")).toBe("5 كانون الثاني 2027");
  });
  it("adds the weekday on request", () => {
    expect(fmtDayLong("2026-11-30", true)).toBe("الاثنين 30 تشرين الثاني 2026");
  });
  it("shows a dash when there is no date", () => {
    expect(fmtDayLong(null)).toBe("—");
    expect(fmtDayLong("bad")).toBe("—");
  });
});
