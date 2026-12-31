import { describe, expect, it } from "vitest";
import { cityKey, cityNameAr } from "./cities-ar";
import { cleanCity, openMmdb, placeOf } from "./mmdb";
import { topCities } from "./summary";

const str = (s: string) => {
  const b = Buffer.from(s);
  return Buffer.concat([Buffer.from([0x40 | b.length]), b]);
};
const map = (n: number) => Buffer.from([0xe0 | n]);

/** Tiny IPv4 city database: one node; 0.0.0.0/1 is a synthetic «PS / Jenin» record, 128.0.0.0/1 has no data. */
function cityFixture(): Buffer {
  const tree = Buffer.from([0, 0, 17, 0, 0, 1]);
  const data = Buffer.concat([
    map(3),
    str("city"), map(1), str("names"), map(1), str("en"), str("Jenin"),
    str("country"), map(1), str("iso_code"), str("PS"),
    str("subdivisions"), Buffer.from([0x00, 0x04]), // empty array
  ]);
  const meta = Buffer.concat([
    map(3),
    str("node_count"), Buffer.from([0xc1, 1]),
    str("record_size"), Buffer.from([0xa1, 24]),
    str("ip_version"), Buffer.from([0xa1, 4]),
  ]);
  return Buffer.concat([tree, Buffer.alloc(16), data, Buffer.from("\xab\xcd\xefMaxMind.com", "latin1"), meta]);
}

describe("city lookup", () => {
  it("reads country and English city from a city record", () => {
    const r = openMmdb(cityFixture());
    expect(r.place("10.0.0.1")).toEqual({ country: "PS", city: "Jenin" });
    expect(r.country("10.0.0.1")).toBe("PS");
    expect(r.place("200.0.0.1")).toBeNull();
  });
  it("parses record shapes", () => {
    expect(placeOf({ country: { iso_code: "JO" } })).toEqual({ country: "JO", city: null });
    expect(placeOf({ country: { iso_code: "xx" }, city: { names: { en: "X" } } })).toBeNull();
    expect(placeOf(null)).toBeNull();
  });
  it("cleans city names", () => {
    expect(cleanCity("  Beit\u0000  Sahur ")).toBe("Beit Sahur");
    expect(cleanCity("")).toBeNull();
    expect(cleanCity(5)).toBeNull();
    expect(cleanCity("a".repeat(81))).toBeNull();
  });
});

describe("Arabic city names", () => {
  it("maps known spellings", () => {
    expect(cityNameAr("Jenin")).toBe("جنين");
    expect(cityNameAr("Nablus")).toBe("نابلس");
    expect(cityNameAr("Ya'bad")).toBe("يعبد");
    expect(cityNameAr("yabad")).toBe("يعبد");
    expect(cityNameAr("Silat ad-Dhahr")).toBe("سيلة الظهر");
    expect(cityNameAr("Mithlun")).toBe("ميثلون");
    expect(cityNameAr("Amman")).toBe("عمّان");
  });
  it("keeps unknown names in English", () => {
    expect(cityNameAr("Springfield")).toBe("Springfield");
  });
  it("normalises keys", () => {
    expect(cityKey(" Al-Bireh ")).toBe("al bireh");
    expect(cityKey("Ya’bad")).toBe("yabad");
  });
  it("adds up views per city, most first", () => {
    const rows = [
      { day: "2026-12-30", country: "PS", city: "Jenin", hits: 2 },
      { day: "2026-12-31", country: "PS", city: "Jenin", hits: 3 },
      { day: "2026-12-31", country: "PS", city: "Nablus", hits: 4 },
    ];
    expect(topCities(rows)).toEqual([
      { country: "PS", city: "Jenin", hits: 5 },
      { country: "PS", city: "Nablus", hits: 4 },
    ]);
  });
});
