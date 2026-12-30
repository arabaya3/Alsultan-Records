import { describe, expect, it } from "vitest";
import { summarize, type StatRow } from "./summary";

describe("summarize", () => {
  it("adds up views, albums and booking clicks", () => {
    const rows: StatRow[] = [
      { day: "2026-12-29", kind: "view", path: "/", hits: 10 },
      { day: "2026-12-30", kind: "view", path: "/", hits: 5 },
      { day: "2026-12-30", kind: "view", path: "/work/albums/a", hits: 7 },
      { day: "2026-12-29", kind: "view", path: "/work/albums/b", hits: 9 },
      { day: "2026-12-30", kind: "view", path: "/work/albums/a", hits: 3 },
      { day: "2026-12-30", kind: "booking", path: "/book", hits: 2 },
    ];
    const s = summarize(rows, ["2026-12-29", "2026-12-30"]);
    expect(s.views).toBe(34);
    expect(s.bookings).toBe(2);
    expect(s.perDay).toEqual([{ day: "2026-12-29", views: 19 }, { day: "2026-12-30", views: 15 }]);
    expect(s.topAlbums).toEqual([{ path: "/work/albums/a", hits: 10 }, { path: "/work/albums/b", hits: 9 }]);
    expect(s.bookingPages).toEqual([{ path: "/book", hits: 2 }]);
  });
});
