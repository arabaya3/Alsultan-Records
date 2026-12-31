import { describe, expect, it } from "vitest";
import { cleanDay, dateFilterParams, hasDateFilter, nextDay, parseCustomerDateFilter } from "./date-filter";

describe("cleanDay", () => {
  it("keeps real days", () => {
    expect(cleanDay("2026-12-31")).toBe("2026-12-31");
    expect(cleanDay(" 2024-02-29 ")).toBe("2024-02-29");
  });
  it("rejects impossible days and other text", () => {
    expect(cleanDay("2026-02-30")).toBe("");
    expect(cleanDay("2025-02-29")).toBe("");
    expect(cleanDay("2026-13-01")).toBe("");
    expect(cleanDay("31/12/2026")).toBe("");
    expect(cleanDay("2026-12-31,id.eq.x")).toBe("");
    expect(cleanDay("")).toBe("");
    expect(cleanDay(undefined)).toBe("");
  });
});

describe("nextDay", () => {
  it("crosses month and year ends", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2024-02-28")).toBe("2024-02-29");
    expect(nextDay("2026-04-30")).toBe("2026-05-01");
  });
});

describe("parseCustomerDateFilter", () => {
  it("defaults to event date with no range", () => {
    const f = parseCustomerDateFilter({});
    expect(f).toEqual({ by: "event", from: "", to: "" });
    expect(hasDateFilter(f)).toBe(false);
    expect(dateFilterParams(f)).toEqual({});
  });
  it("accepts created and unknown values fall back to event", () => {
    expect(parseCustomerDateFilter({ by: "created", from: "2026-01-01" }).by).toBe("created");
    expect(parseCustomerDateFilter({ by: "nope", from: "2026-01-01" }).by).toBe("event");
  });
  it("swaps a reversed range and drops invalid ends", () => {
    expect(parseCustomerDateFilter({ from: "2026-06-30", to: "2026-06-01" })).toEqual({ by: "event", from: "2026-06-01", to: "2026-06-30" });
    expect(parseCustomerDateFilter({ from: "bad", to: "2026-06-01" })).toEqual({ by: "event", from: "", to: "2026-06-01" });
  });
  it("builds URL params for a one-sided range", () => {
    expect(dateFilterParams(parseCustomerDateFilter({ by: "created", to: "2026-06-01" }))).toEqual({ by: "created", to: "2026-06-01" });
  });
});
