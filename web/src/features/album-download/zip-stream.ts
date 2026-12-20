/**
 * A ZIP written piece by piece (pure, no I/O): the caller sends each returned chunk to the response as soon as it
 * has it, so a download of hundreds of photos never sits in memory — one photo at a time.
 *
 * Entries are STORED (no compression: WebP/JPEG do not shrink) with sizes and CRC in the local header, the form
 * every unzipper reads (Windows, macOS, iOS Files, Android). Names are UTF-8. No ZIP64: a part stays far below
 * 4 GB and 65,535 files (ZIP_MAX_ENTRIES / ZIP_MAX_BYTES are enforced by the caller through `canAdd`).
 */
export const ZIP_MAX_ENTRIES = 5000;
export const ZIP_MAX_BYTES = 1_500_000_000;

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

/** Only a plain file name reaches the archive: no folders, no control characters, no reserved characters. */
export function safeEntryName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, "-").replace(/^\.+/, "").trim().slice(0, 150);
  return cleaned || "file";
}

type Entry = { name: Uint8Array; crc: number; size: number; offset: number; time: number; date: number };

export class ZipWriter {
  private entries: Entry[] = [];
  private offset = 0;
  private names = new Set<string>();
  private stamp: { time: number; date: number };

  constructor(now: Date = new Date()) {
    this.stamp = dosDateTime(now);
  }

  get count(): number {
    return this.entries.length;
  }
  get bytes(): number {
    return this.offset;
  }
  canAdd(size: number): boolean {
    return this.entries.length < ZIP_MAX_ENTRIES && this.offset + size + 200 < ZIP_MAX_BYTES;
  }

  /** One file: returns the bytes to send now (header + data). A repeated name gets a numeric suffix. */
  add(name: string, data: Uint8Array): Uint8Array {
    const base = safeEntryName(name);
    const dot = base.lastIndexOf(".");
    let unique = base;
    for (let n = 2; this.names.has(unique.toLowerCase()); n++) {
      unique = dot > 0 ? `${base.slice(0, dot)}-${n}${base.slice(dot)}` : `${base}-${n}`;
    }
    this.names.add(unique.toLowerCase());
    const nameBytes = new TextEncoder().encode(unique);
    const crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true); // version needed
    head.setUint16(6, 0x0800, true); // UTF-8 names
    head.setUint16(8, 0, true); // stored
    head.setUint16(10, this.stamp.time, true);
    head.setUint16(12, this.stamp.date, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, data.length, true);
    head.setUint32(22, data.length, true);
    head.setUint16(26, nameBytes.length, true);
    head.setUint16(28, 0, true);
    const out = new Uint8Array(30 + nameBytes.length + data.length);
    out.set(new Uint8Array(head.buffer), 0);
    out.set(nameBytes, 30);
    out.set(data, 30 + nameBytes.length);
    this.entries.push({ name: nameBytes, crc, size: data.length, offset: this.offset, ...this.stamp });
    this.offset += out.length;
    return out;
  }

  /** The central directory and the end record: the last bytes of the archive. */
  finish(): Uint8Array {
    const dirSize = this.entries.reduce((n, e) => n + 46 + e.name.length, 0);
    const out = new Uint8Array(dirSize + 22);
    const view = new DataView(out.buffer);
    let p = 0;
    for (const e of this.entries) {
      view.setUint32(p, 0x02014b50, true);
      view.setUint16(p + 4, 20, true);
      view.setUint16(p + 6, 20, true);
      view.setUint16(p + 8, 0x0800, true);
      view.setUint16(p + 10, 0, true);
      view.setUint16(p + 12, e.time, true);
      view.setUint16(p + 14, e.date, true);
      view.setUint32(p + 16, e.crc, true);
      view.setUint32(p + 20, e.size, true);
      view.setUint32(p + 24, e.size, true);
      view.setUint16(p + 28, e.name.length, true);
      // extra, comment, disk, internal attrs, external attrs = 0
      view.setUint32(p + 42, e.offset, true);
      out.set(e.name, p + 46);
      p += 46 + e.name.length;
    }
    view.setUint32(p, 0x06054b50, true);
    view.setUint16(p + 8, this.entries.length, true);
    view.setUint16(p + 10, this.entries.length, true);
    view.setUint32(p + 12, dirSize, true);
    view.setUint32(p + 16, this.offset, true);
    return out;
  }
}

const EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "image/avif": "avif" };

/** Extension for a served image type (the original keeps its own type: JPEG stays .jpg). */
export function photoExt(contentType: string): string {
  return EXT[contentType.split(";")[0].trim().toLowerCase()] ?? "jpg";
}

/** «12.jpg»: the photo's number in the album (owner 2026-12-20: photos are named 1, 2, 3 …), so names match across
 *  parts and between a single download and the ZIP. `label` is kept for the call sites; the archive carries it. */
export function photoFileName(_label: string, position: number, contentType: string): string {
  return `${position}.${photoExt(contentType)}`;
}

/** Archive name of a part: the first is «<label>.zip», later ones «<label>-2.zip», … */
export function partFileName(label: string, part: number): string {
  return part <= 1 ? `${label}.zip` : `${label}-${part}.zip`;
}

/** ASCII label built on the server from the album slug only (never from visitor text). */
export function downloadLabel(slug: string): string {
  return `sultan-records-${slug.replace(/[^a-z0-9-]/g, "").slice(0, 80)}`;
}
