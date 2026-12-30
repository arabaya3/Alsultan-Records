import { describe, expect, it } from "vitest";
import { countryName, summarize, topCountries, type CountryRow, type StatRow } from "./summary";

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

describe("topAlbums", () => {
  it("keeps the 10 most opened albums only", () => {
    const rows: StatRow[] = Array.from({ length: 12 }, (_, i) => ({ day: "2026-12-30", kind: "view", path: `/work/albums/a${i}`, hits: i + 1 }));
    const top = summarize(rows, ["2026-12-30"]).topAlbums;
    expect(top).toHaveLength(10);
    expect(top[0]).toEqual({ path: "/work/albums/a11", hits: 12 });
  });
});

describe("countries", () => {
  it("adds up views per country, most first", () => {
    const rows: CountryRow[] = [
      { day: "2026-12-29", country: "PS", hits: 4 },
      { day: "2026-12-30", country: "PS", hits: 3 },
      { day: "2026-12-30", country: "JO", hits: 5 },
      { day: "2026-12-30", country: "AE", hits: 5 },
    ];
    expect(topCountries(rows)).toEqual([{ country: "PS", hits: 7 }, { country: "AE", hits: 5 }, { country: "JO", hits: 5 }]);
    expect(topCountries(rows, 1)).toHaveLength(1);
  });
  it("names countries in Arabic", () => {
    expect(countryName("JO")).toBe("الأردن");
    expect(countryName("PS")).toContain("فلسطين");
    expect(countryName("bad!")).toBe("bad!");
  });
});
