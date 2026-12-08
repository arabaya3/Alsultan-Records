import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { analysePhoto } from "./model";

// Loads the real model files (web/models/face) and runs them on generated pictures. No photo of a person is used
// here or anywhere in the repository; accuracy on faces was measured outside it (docs/album-people.md).
describe("analysePhoto", () => {
  it("loads the models and finds no face in a picture without one", async () => {
    const w = 1200, h = 800;
    const px = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([(x * 255) / w, (y * 255) / h, 90], (y * w + x) * 3);
    const webp = await sharp(px, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 80 }).toBuffer();
    expect(await analysePhoto(webp)).toEqual([]);
  }, 60_000);

  it("fails clearly on bytes that are not an image", async () => {
    await expect(analysePhoto(Buffer.from("not an image"))).rejects.toThrow();
  }, 60_000);
});
