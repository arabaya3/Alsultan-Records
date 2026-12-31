export type StatRow = { day: string; kind: "view" | "booking"; path: string; hits: number };

/** Dashboard numbers from the daily rows: totals, views per day (oldest first), top albums, booking pages. */
export function summarize(rows: StatRow[], days: string[]) {
  const sum = (k: StatRow["kind"]) => rows.filter((r) => r.kind === k).reduce((a, r) => a + r.hits, 0);
  const perDay = days.map((d) => ({ day: d, views: rows.filter((r) => r.kind === "view" && r.day === d).reduce((a, r) => a + r.hits, 0) }));
  const group = (list: StatRow[]) => {
    const m = new Map<string, number>();
    for (const r of list) m.set(r.path, (m.get(r.path) ?? 0) + r.hits);
    return [...m].map(([path, hits]) => ({ path, hits })).sort((a, b) => b.hits - a.hits || a.path.localeCompare(b.path));
  };
  return {
    views: sum("view"),
    bookings: sum("booking"),
    perDay,
    topAlbums: group(rows.filter((r) => r.kind === "view" && r.path.startsWith("/work/albums/"))).slice(0, 10),
    topPages: group(rows.filter((r) => r.kind === "view" && !r.path.startsWith("/work/albums/"))).slice(0, 10),
    bookingPages: group(rows.filter((r) => r.kind === "booking")).slice(0, 10),
  };
}

export type CountryRow = { day: string; country: string; hits: number };

/** Views per country over the period, most first (top n). */
export function topCountries(rows: CountryRow[], n = 15) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.country, (m.get(r.country) ?? 0) + r.hits);
  return [...m]
    .map(([country, hits]) => ({ country, hits }))
    .sort((a, b) => b.hits - a.hits || a.country.localeCompare(b.country))
    .slice(0, n);
}

export type CityRow = { day: string; country: string; city: string; hits: number };

/** Views per city (with its country) over the period, most first (top n). */
export function topCities(rows: CityRow[], n = 20) {
  const m = new Map<string, { country: string; city: string; hits: number }>();
  for (const r of rows) {
    const k = `${r.country}|${r.city}`;
    const e = m.get(k) ?? { country: r.country, city: r.city, hits: 0 };
    e.hits += r.hits;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.hits - a.hits || a.city.localeCompare(b.city)).slice(0, n);
}

/** Arabic country name for a two-letter code («PS» gives «فلسطين»); the code itself when unknown. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["ar"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
