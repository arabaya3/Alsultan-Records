import "server-only";
import path from "node:path";
import { promises as fs } from "node:fs";
import sharp from "sharp";
import { watermarkBox } from "./rules";

/**
 * Studio logo on live photos (owner request 2027-01-01): top-right corner, sized from the photo's shorter side so it
 * looks the same on portrait and landscape shots, as on the studio's hand-made album photos. Only the live ingest
 * uses it; admin uploads stay unchanged.
 *
 * Quality: the photo is decoded once, upright (EXIF orientation applied, so the logo lands in the corner people see),
 * and re-encoded as a high-quality JPEG with full colour resolution (4:4:4). EXIF (capture time, camera) and the colour
 * profile are kept.
 */
const LOGO_PATH = path.join(process.cwd(), "public", "brand", "live-watermark.png");
let logo: Promise<Buffer> | null = null;

function loadLogo(): Promise<Buffer> {
  logo ??= fs.readFile(LOGO_PATH).catch((e) => {
    logo = null;
    throw e;
  });
  return logo;
}

export const WATERMARK_JPEG_QUALITY = 96;

export async function addLiveWatermark(jpeg: Buffer): Promise<Buffer> {
  const meta = await sharp(jpeg).metadata();
  let width = meta.width ?? 0;
  let height = meta.height ?? 0;
  if ((meta.orientation ?? 1) >= 5) [width, height] = [height, width];
  if (!width || !height) throw new Error("no image size");

  const logoBuf = await loadLogo();
  const lm = await sharp(logoBuf).metadata();
  const box = watermarkBox(width, height, lm.width ?? 1, lm.height ?? 1);
  const mark = await sharp(logoBuf).resize({ width: box.width, height: box.height, fit: "fill", kernel: "lanczos3" }).png().toBuffer();

  return sharp(jpeg)
    .rotate()
    .composite([{ input: mark, left: box.left, top: box.top }])
    .keepMetadata()
    .jpeg({ quality: WATERMARK_JPEG_QUALITY, chromaSubsampling: "4:4:4", mozjpeg: false })
    .toBuffer();
}
