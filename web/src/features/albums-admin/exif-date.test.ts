import { describe, expect, it } from "vitest";
import { exifTakenAt, likelyEventDate } from "./exif-date";

/** Minimal little-endian TIFF: IFD0 → ExifIFD pointer → DateTimeOriginal. Synthetic bytes, no real photo. */
function tiff(date: string, le = true): Uint8Array {
  const b = new Uint8Array(200);
  const v = new DataView(b.buffer);
  b.set(le ? [0x49, 0x49] : [0x4d, 0x4d]);
  v.setUint16(2, 42, le);
  v.setUint32(4, 8, le); // IFD0 at 8
  v.setUint16(8, 1, le); // one entry
  v.setUint16(10, 0x8769, le); // ExifIFD pointer
  v.setUint16(12, 4, le);
  v.setUint32(14, 1, le);
  v.setUint32(18, 26, le); // ExifIFD at 26
  v.setUint16(26, 1, le);
  v.setUint16(28, 0x9003, le);
  v.setUint16(30, 2, le);
  v.setUint32(32, 20, le);
  v.setUint32(36, 60, le); // string at 60
  b.set([...date, "\0"].map((c) => c.charCodeAt(0)), 60);
  return b;
}

function jpeg(t: Uint8Array): Uint8Array {
  const head = [0xff, 0xd8, 0xff, 0xe1, (t.length + 8) >> 8, (t.length + 8) & 0xff, ..."Exif".split("").map((c) => c.charCodeAt(0)), 0, 0];
  const out = new Uint8Array(head.length + t.length);
  out.set(head);
  out.set(t, head.length);
  return out;
}

describe("exifTakenAt", () => {
  it("reads DateTimeOriginal from TIFF (both byte orders) and JPEG", () => {
    expect(exifTakenAt(tiff("2026:12:20 18:45:03"))).toBe("2026-12-20T18:45:03");
    expect(exifTakenAt(tiff("2025:07:01 09:00:00", false))).toBe("2025-07-01T09:00:00");
    expect(exifTakenAt(jpeg(tiff("2024:05:30 21:10:59")))).toBe("2024-05-30T21:10:59");
  });
  it("returns null for no EXIF, junk or an impossible date", () => {
    expect(exifTakenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull();
    expect(exifTakenAt(new Uint8Array(4))).toBeNull();
    expect(exifTakenAt(tiff("0000:00:00 00:00:00"))).toBeNull();
  });
});

describe("likelyEventDate", () => {
  it("picks the day most photos were taken", () => {
    expect(likelyEventDate(["2026-12-19T23:50:00", "2026-12-20T18:00:00", "2026-12-20T19:00:00", null])).toBe("2026-12-20");
    expect(likelyEventDate([null, undefined])).toBeNull();
  });
});
