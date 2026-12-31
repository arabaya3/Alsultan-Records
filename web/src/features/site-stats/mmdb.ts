/**
 * Minimal MaxMind DB (.mmdb) reader: enough to read `country.iso_code` and `city.names.en` from a country or city
 * database (DB-IP «IP to Country Lite» / «IP to City Lite», CC-BY 4.0, or MaxMind GeoLite2). About 100 lines instead of a dependency.
 * Format: https://maxmind.github.io/MaxMind-DB/
 */
const MARKER = Buffer.from("\xab\xcd\xefMaxMind.com", "latin1");

export type Value = string | number | boolean | Buffer | Value[] | { [k: string]: Value } | null;

function decoder(buf: Buffer, base: number) {
  const uint = (at: number, n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + buf[at + i];
    return v;
  };
  const decode = (start: number): [Value, number] => {
    let at = start;
    const cb = buf[at++];
    let type = cb >> 5;
    if (type === 1) {
      const ss = (cb >> 3) & 3;
      const v = cb & 7;
      let p: number;
      if (ss === 0) p = v * 256 + buf[at];
      else if (ss === 1) p = v * 65536 + uint(at, 2) + 2048;
      else if (ss === 2) p = v * 16777216 + uint(at, 3) + 526336;
      else p = uint(at, 4);
      return [decode(base + p)[0], at + ss + 1];
    }
    if (type === 0) type = 7 + buf[at++];
    let size = cb & 31;
    if (size === 29) size = 29 + buf[at++];
    else if (size === 30) {
      size = 285 + uint(at, 2);
      at += 2;
    } else if (size === 31) {
      size = 65821 + uint(at, 3);
      at += 3;
    }
    switch (type) {
      case 2:
        return [buf.toString("utf8", at, at + size), at + size];
      case 3:
        return [buf.readDoubleBE(at), at + 8];
      case 4:
        return [buf.subarray(at, at + size), at + size];
      case 5:
      case 6:
      case 9:
      case 10:
        return [uint(at, size), at + size];
      case 8:
        return [size ? buf.readIntBE(at, size) : 0, at + size];
      case 14:
        return [size !== 0, at];
      case 15:
        return [buf.readFloatBE(at), at + 4];
      case 7: {
        const o: { [k: string]: Value } = {};
        for (let i = 0; i < size; i++) {
          const [k, a1] = decode(at);
          const [v, a2] = decode(a1);
          o[String(k)] = v;
          at = a2;
        }
        return [o, at];
      }
      case 11: {
        const arr: Value[] = [];
        for (let i = 0; i < size; i++) {
          const [v, a] = decode(at);
          arr.push(v);
          at = a;
        }
        return [arr, at];
      }
      default:
        throw new Error(`mmdb: unsupported type ${type}`);
    }
  };
  return decode;
}

/** IPv4 dotted or IPv6 text to bytes (4 or 16), or null. */
export function ipBytes(ip: string): number[] | null {
  const s = ip.trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) {
    const b = v4.slice(1).map(Number);
    return b.every((n) => n <= 255) ? b : null;
  }
  if (!s.includes(":") || !/^[0-9a-fA-F:.]+$/.test(s)) return null;
  let text = s;
  let tailBytes: number[] = [];
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    const t = ipBytes(tail[1]);
    if (!t) return null;
    tailBytes = t;
    text = s.slice(0, -tail[1].length) + "0:0";
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const part = (h: string) => (h ? h.split(":") : []);
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (fill < 0 || (halves.length === 1 && fill !== 0)) return null;
  const groups = [...head, ...Array<string>(fill).fill("0"), ...rest];
  if (groups.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  const out = groups.flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255]);
  if (tailBytes.length) out.splice(12, 4, ...tailBytes);
  return out;
}

export type Place = { country: string; city: string | null };
export type Reader = { country(ip: string): string | null; place(ip: string): Place | null };

/** A city name from the file: control characters removed, single spaces, trimmed, at most 80 characters; else null. */
export function cleanCity(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return s && s.length <= 80 ? s : null;
}

type GeoRecord = { country?: { iso_code?: unknown }; city?: { names?: { en?: unknown } } } | null;

/** Country code and English city name from one record (GeoLite2-City / DB-IP City Lite shape; country files give city null). */
export function placeOf(rec: GeoRecord): Place | null {
  const code = rec?.country?.iso_code;
  if (typeof code !== "string" || !/^[A-Z]{2}$/.test(code)) return null;
  return { country: code, city: cleanCity(rec?.city?.names?.en) };
}

/** Opens a .mmdb file already read into memory. Throws on a file that is not an MMDB. */
export function openMmdb(buf: Buffer): Reader {
  const m = buf.lastIndexOf(MARKER);
  if (m < 0) throw new Error("mmdb: metadata not found");
  const metaStart = m + MARKER.length;
  const meta = decoder(buf, metaStart)(metaStart)[0] as { node_count: number; record_size: number; ip_version: number };
  const { node_count: nodes, record_size: rs, ip_version: ver } = meta;
  if (![24, 28, 32].includes(rs)) throw new Error(`mmdb: record size ${rs}`);
  const nodeBytes = (rs * 2) / 8;
  const dataStart = nodes * nodeBytes + 16;
  const decode = decoder(buf, dataStart);
  const record = (node: number, bit: number) => {
    const at = node * nodeBytes;
    if (rs === 24) return buf.readUIntBE(at + bit * 3, 3);
    if (rs === 32) return buf.readUInt32BE(at + bit * 4);
    return bit
      ? (buf[at + 3] & 0x0f) * 16777216 + buf.readUIntBE(at + 4, 3)
      : (buf[at + 3] >> 4) * 16777216 + buf.readUIntBE(at, 3);
  };
  let v4Start = 0;
  if (ver === 6) for (let i = 0; i < 96 && v4Start < nodes; i++) v4Start = record(v4Start, 0);
  return {
    place(ip) {
      const b = ipBytes(ip);
      if (!b || (b.length === 16 && ver === 4)) return null;
      let node = b.length === 4 ? v4Start : 0;
      for (let i = 0; i < b.length * 8 && node < nodes; i++) node = record(node, (b[i >> 3] >> (7 - (i & 7))) & 1);
      if (node <= nodes) return null;
      return placeOf(decode(dataStart + (node - nodes) - 16)[0] as GeoRecord);
    },
    country(ip) {
      return this.place(ip)?.country ?? null;
    },
  };
}
