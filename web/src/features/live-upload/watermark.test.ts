import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { watermarkBox } from "./rules";
import { addLiveWatermark } from "./watermark";

/** Synthetic grey photo (no real media). */
async function photo(width: number, height: number, orientation?: number) {
  const img = sharp({ create: { width, height, channels: 3, background: { r: 128, g: 128, b: 128 } } });
  return img
    .withExif({ IFD0: { Make: "Canon", Model: "EOS R6m2" }, IFD2: { DateTimeOriginal: "2026:12:31 22:46:00" } })
    .withMetadata(orientation ? { orientation } : {})
    .jpeg({ quality: 95 })
    .toBuffer();
}

/** Mean colour distance from the grey background inside a rectangle. */
async function changed(buf: Buffer, left: number, top: number, width: number, height: number) {
  const { data } = await sharp(buf).extract({ left, top, width, height }).raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += Math.abs(data[i] - 128);
  return sum / data.length;
}

describe("addLiveWatermark", () => {
  it("adds the logo top-right and leaves the rest of the photo alone", async () => {
    const out = await addLiveWatermark(await photo(1200, 1800));
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([1200, 1800]);
    const box = watermarkBox(1200, 1800, 1400, 1171);
    expect(await changed(out, box.left, box.top, box.width, box.height)).toBeGreaterThan(10);
    expect(await changed(out, 0, 900, 400, 400)).toBeLessThan(2);
    expect(await changed(out, 20, 20, 300, 200)).toBeLessThan(2);
  });

  it("uses the visible top-right corner of a rotated camera photo and keeps EXIF", async () => {
    // Stored 1800x1200 with orientation 6: people see it as 1200x1800 portrait.
    const out = await addLiveWatermark(await photo(1800, 1200, 6));
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([1200, 1800]);
    expect(m.orientation ?? 1).toBe(1);
    expect(m.exif).toBeTruthy();
    const box = watermarkBox(1200, 1800, 1400, 1171);
    expect(await changed(out, box.left, box.top, box.width, box.height)).toBeGreaterThan(10);
    expect(await changed(out, 0, 1400, 300, 300)).toBeLessThan(2);
  });

  it("keeps full colour resolution", async () => {
    const out = await addLiveWatermark(await photo(800, 600));
    const m = await sharp(out).metadata();
    expect(m.chromaSubsampling).toBe("4:4:4");
  });
});
