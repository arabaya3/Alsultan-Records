import { describe, expect, it } from "vitest";
import { parseSearchDate } from "./search-date";

describe("parseSearchDate", () => {
  it("reads a day in the accepted forms", () => {
    const want = { from: "2026-12-31", to: "2026-12-31" };
    for (const q of ["2026-12-31", "31/12/2026", "31-12-2026", "31.12.2026", " 31/12/2026 ", "٣١/١٢/٢٠٢٦"]) expect(parseSearchDate(q)).toEqual(want);
    expect(parseSearchDate("1/2/2026")).toEqual({ from: "2026-02-01", to: "2026-02-01" });
  });
  it("reads a month as its whole range", () => {
    expect(parseSearchDate("12/2026")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(parseSearchDate("2-2028")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(parseSearchDate("2026-06")).toEqual({ from: "2026-06-01", to: "2026-06-30" });
  });
  it("rejects non-dates and impossible dates", () => {
    for (const q of ["", "Ahmad", "0599123456", "31/02/2026", "13/2026", "2026-13-01", "1/1/1800", "2026-12-31,id.eq.x", "12/2026)"]) expect(parseSearchDate(q)).toBeNull();
    expect(parseSearchDate(undefined)).toBeNull();
  });
});
