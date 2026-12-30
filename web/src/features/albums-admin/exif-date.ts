/**
 * Capture time from a photo's first bytes: EXIF DateTimeOriginal (0x9003), else DateTime (0x0132). Reads JPEG
 * (APP1 «Exif») and TIFF-based files (TIFF, DNG, CR2, NEF, ARW, …). Returns «YYYY-MM-DDTHH:MM:SS» in the camera's
 * own clock (no time zone; cameras do not record one reliably), or null. Never throws.
 */
export function exifTakenAt(buf: Uint8Array): string | null {
  try {
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let tiff = -1;
    if (v.getUint16(0) === 0xffd8) {
      let p = 2;
      while (p + 4 <= buf.length && v.getUint8(p) === 0xff) {
        const marker = v.getUint8(p + 1);
        const len = v.getUint16(p + 2);
        if (marker === 0xe1 && String.fromCharCode(...buf.subarray(p + 4, p + 8)) === "Exif") {
          tiff = p + 10;
          break;
        }
        if (marker === 0xda) break;
        p += 2 + len;
      }
    } else if ((buf[0] === 0x49 && buf[1] === 0x49) || (buf[0] === 0x4d && buf[1] === 0x4d)) tiff = 0;
    if (tiff < 0 || tiff + 8 > buf.length) return null;
    const le = v.getUint16(tiff) === 0x4949;
    const u16 = (o: number) => v.getUint16(tiff + o, le);
    const u32 = (o: number) => v.getUint32(tiff + o, le);
    const readIfd = (off: number) => {
      const out = new Map<number, number>();
      if (off <= 0 || tiff + off + 2 > buf.length) return out;
      const n = u16(off);
      for (let i = 0; i < n && tiff + off + 2 + i * 12 + 12 <= buf.length; i++) {
        const e = off + 2 + i * 12;
        out.set(u16(e), e);
      }
      return out;
    };
    const ascii = (entry: number) => {
      const count = u32(entry + 4);
      const at = count > 4 ? u32(entry + 8) : entry + 8;
      if (tiff + at + count > buf.length) return null;
      return String.fromCharCode(...buf.subarray(tiff + at, tiff + at + count)).replace(/\0+$/, "");
    };
    const ifd0 = readIfd(u32(4));
    const exifPtr = ifd0.get(0x8769);
    const sub = exifPtr !== undefined ? readIfd(u32(exifPtr + 8)) : new Map<number, number>();
    const entry = sub.get(0x9003) ?? sub.get(0x9004) ?? ifd0.get(0x0132);
    const raw = entry !== undefined ? ascii(entry) : null;
    const m = raw?.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (!m) return null;
    const [, y, mo, d, h, mi, s] = m;
    if (+y < 1990 || +y > 2100 || +mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
    return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
  } catch {
    return null;
  }
}

/** Most common capture day among the photos (the occasion's day), or null. */
export function likelyEventDate(takenAt: (string | null | undefined)[]): string | null {
  const count = new Map<string, number>();
  for (const t of takenAt) if (t) count.set(t.slice(0, 10), (count.get(t.slice(0, 10)) ?? 0) + 1);
  let best: string | null = null;
  for (const [d, n] of count) if (!best || n > count.get(best)!) best = d;
  return best;
}
