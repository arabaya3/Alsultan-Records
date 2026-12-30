import { describe, expect, it } from "vitest";
import { newestEventFirst } from "./gallery-model";

const a = (id: string, event_date: string | null, listed_at: string) => ({ id, event_date, listed_at, published_at: listed_at, created_at: listed_at });

describe("newestEventFirst", () => {
  it("orders by the occasion date, not the publish time", () => {
    const old2022 = a("old", "2022-06-01", "2026-12-30T10:00:00Z");
    const recent = a("recent", "2026-12-20", "2026-12-21T10:00:00Z");
    expect(newestEventFirst([old2022, recent]).map((x) => x.id)).toEqual(["recent", "old"]);
  });
  it("uses the publish day when there is no event date, and the newest published on the same day", () => {
    const noDate = a("nodate", null, "2026-12-10T09:00:00Z");
    const sameDayEarly = a("early", "2026-12-15", "2026-12-16T08:00:00Z");
    const sameDayLate = a("late", "2026-12-15", "2026-12-17T08:00:00Z");
    expect(newestEventFirst([noDate, sameDayEarly, sameDayLate]).map((x) => x.id)).toEqual(["late", "early", "nodate"]);
  });
});
