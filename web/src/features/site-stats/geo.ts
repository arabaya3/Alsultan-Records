import "server-only";
import { readFileSync } from "node:fs";
import { openMmdb, type Reader } from "./mmdb";

let reader: Reader | null | undefined;

/**
 * Country code for an IP from the offline file at GEOIP_DB_PATH (placed by ops).
 * The IP is only looked up in memory: it is never logged, sent anywhere or stored.
 * No file, a bad file or an unknown IP gives null (the page view is still counted, just without a country).
 */
export function countryOf(ip: string): string | null {
  if (reader === undefined) {
    const file = process.env.GEOIP_DB_PATH?.trim();
    try {
      reader = file ? openMmdb(readFileSync(file)) : null;
    } catch {
      reader = null;
    }
  }
  try {
    return reader?.country(ip) ?? null;
  } catch {
    return null;
  }
}
