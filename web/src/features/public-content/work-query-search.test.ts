import { describe, expect, it } from "vitest";
import { parseWorkQuery, workHref } from "./gallery-model";

describe("work query search", () => {
  it("reads, trims and caps ?q", () => {
    expect(parseWorkQuery({ tab: "videos", q: "  عمران   2026 " }).q).toBe("عمران 2026");
    expect(parseWorkQuery({ tab: "videos", q: "x".repeat(200) }).q).toHaveLength(80);
    expect(parseWorkQuery({ tab: "videos" }).q).toBeNull();
  });
  it("keeps the search in video links (category and next page)", () => {
    expect(workHref({ cat: "weddings", q: "عمران", page: 2 })).toBe(`/work?tab=videos&cat=weddings&q=${encodeURIComponent("عمران")}&page=2`);
  });
});
