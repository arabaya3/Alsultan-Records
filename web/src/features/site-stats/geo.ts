import "server-only";
import { readFileSync } from "node:fs";
import { openMmdb, type Place, type Reader } from "./mmdb";

let reader: Reader | null | undefined;

/**
 * Opens one offline file, once, on first use: the city file (GEOIP_CITY_DB_PATH, DB-IP City Lite, about 130 MB)
 * when set and readable, else the country file (GEOIP_DB_PATH). Only one file is ever held in memory, as one
 * buffer: the city file also carries the country.
 */
function open(): Reader | null {
  if (reader !== undefined) return reader;
  reader = null;
  for (const file of [process.env.GEOIP_CITY_DB_PATH?.trim(), process.env.GEOIP_DB_PATH?.trim()]) {
    if (!file) continue;
    try {
      reader = openMmdb(readFileSync(file));
      break;
    } catch {
      // try the next file
    }
  }
  return reader;
}

/**
 * Country code and English city name for an IP (city is null with the country file or when the file has none).
 * The IP is only looked up in memory: it is never logged, sent anywhere or stored.
 * No file, a bad file or an unknown IP gives null (the page view is still counted).
 */
export function placeOf(ip: string): Place | null {
  try {
    return open()?.place(ip) ?? null;
  } catch {
    return null;
  }
}

/** Country code only. */
export function countryOf(ip: string): string | null {
  return placeOf(ip)?.country ?? null;
}
