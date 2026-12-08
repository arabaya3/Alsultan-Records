/**
 * Pure maths of the face pipeline (no I/O, no model): decoding the detector's output, overlap removal, the alignment
 * of a face to the recogniser's template, and the vector helpers. Kept apart from model.ts so it is unit-tested
 * without the ONNX runtime.
 *
 * Models (web/models/face, licences next to them):
 *   detector   YuNet 2023mar  (MIT)        input 1×3×640×640 BGR 0..255; outputs cls/obj/bbox/kps at strides 8,16,32
 *   recogniser SFace 2021dec  (Apache-2.0) input 1×3×112×112 RGB 0..255, face aligned on 5 landmarks; output 128 floats
 */

export const DET_SIZE = 640;
export const REC_SIZE = 112;
export const EMBEDDING_DIM = 128;
export const FACE_MODEL = "yunet-2023mar+sface-2021dec";

/** A detection is kept when the detector is this sure it is a face. */
export const MIN_FACE_SCORE = 0.8;
/** …and the face is at least this many pixels (√area) in the analysed copy (≤ 1600 px): smaller or blurred faces in
 *  the background give unreliable vectors, so their photos simply stay in «كل الصور». */
export const MIN_FACE_PX = 40;
/** Largest faces kept per photo (a crowd shot does not flood the album with strangers). */
export const MAX_FACES_PER_PHOTO = 24;

export type Rgb = { data: Uint8Array; width: number; height: number };
/** Box and landmarks in pixels of the analysed image. lm = 5 points (x,y): eyes, nose, mouth corners. */
export type Detection = { x: number; y: number; w: number; h: number; score: number; lm: number[] };

/** The 5 landmark positions the recogniser was trained on (ArcFace template, 112×112). */
const TEMPLATE = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];

export type YunetOutputs = Record<string, { data: ArrayLike<number> }>;

/**
 * Detector output → boxes in image pixels. The region (x0, y0) of the image was scaled by `scale` into the top-left
 * of the 640×640 input, so a value is divided by `scale` and moved by the region's origin.
 */
export function decodeYunet(out: YunetOutputs, scale: number, x0: number, y0: number, scoreMin = MIN_FACE_SCORE): Detection[] {
  const faces: Detection[] = [];
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  for (const s of [8, 16, 32]) {
    const cols = DET_SIZE / s;
    const rows = DET_SIZE / s;
    const cls = out[`cls_${s}`]?.data;
    const obj = out[`obj_${s}`]?.data;
    const bb = out[`bbox_${s}`]?.data;
    const kp = out[`kps_${s}`]?.data;
    if (!cls || !obj || !bb || !kp) throw new Error("unexpected detector output");
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const score = Math.sqrt(clamp(cls[i]) * clamp(obj[i]));
        if (!(score >= scoreMin)) continue;
        const cx = (c + bb[i * 4]) * s;
        const cy = (r + bb[i * 4 + 1]) * s;
        const bw = Math.exp(bb[i * 4 + 2]) * s;
        const bh = Math.exp(bb[i * 4 + 3]) * s;
        const lm: number[] = [];
        for (let n = 0; n < 5; n++) {
          lm.push(((kp[i * 10 + 2 * n] + c) * s) / scale + x0, ((kp[i * 10 + 2 * n + 1] + r) * s) / scale + y0);
        }
        faces.push({ x: (cx - bw / 2) / scale + x0, y: (cy - bh / 2) / scale + y0, w: bw / scale, h: bh / scale, score, lm });
      }
    }
  }
  return faces;
}

export function iou(a: Pick<Detection, "x" | "y" | "w" | "h">, b: Pick<Detection, "x" | "y" | "w" | "h">): number {
  const iw = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const ih = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = iw * ih;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/** Keeps the surest box of every overlapping set. */
export function nms(faces: Detection[], threshold = 0.3): Detection[] {
  const keep: Detection[] = [];
  for (const f of [...faces].sort((a, b) => b.score - a.score)) {
    if (!keep.some((k) => iou(k, f) > threshold)) keep.push(f);
  }
  return keep;
}

/** The faces worth a vector: sure enough, large enough, inside the image; largest first, capped. */
export function usableFaces(faces: Detection[], img: { width: number; height: number }): Detection[] {
  return faces
    .map((f) => {
      const x = Math.max(0, f.x);
      const y = Math.max(0, f.y);
      return { ...f, x, y, w: Math.min(img.width, f.x + f.w) - x, h: Math.min(img.height, f.y + f.h) - y };
    })
    .filter((f) => f.w > 0 && f.h > 0 && f.score >= MIN_FACE_SCORE && Math.sqrt(f.w * f.h) >= MIN_FACE_PX)
    .sort((a, b) => b.w * b.h - a.w * a.h)
    .slice(0, MAX_FACES_PER_PHOTO);
}

/**
 * Least-squares similarity transform (rotation + uniform scale + shift, no mirror) taking `src` points onto `dst`.
 * Returns [a, b, tx, ty] with  x' = a·x − b·y + tx,  y' = b·x + a·y + ty.
 */
export function similarity(src: ArrayLike<number>, dst: ArrayLike<number>): [number, number, number, number] {
  const n = src.length / 2;
  let sx = 0, sy = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    sx += src[2 * i];
    sy += src[2 * i + 1];
    dx += dst[2 * i];
    dy += dst[2 * i + 1];
  }
  sx /= n; sy /= n; dx /= n; dy /= n;
  let dotSum = 0, crossSum = 0, den = 0;
  for (let i = 0; i < n; i++) {
    const x = src[2 * i] - sx, y = src[2 * i + 1] - sy, u = dst[2 * i] - dx, v = dst[2 * i + 1] - dy;
    dotSum += x * u + y * v;
    crossSum += x * v - y * u;
    den += x * x + y * y;
  }
  if (!(den > 0)) return [1, 0, dx - sx, dy - sy];
  const a = dotSum / den, b = crossSum / den;
  return [a, b, dx - (a * sx - b * sy), dy - (b * sx + a * sy)];
}

/** The face warped onto the recogniser's template: 3 planes (R, G, B) of 112×112 floats 0..255, bilinear. */
export function alignCrop(img: Rgb, lm: ArrayLike<number>, size = REC_SIZE): Float32Array {
  const [a, b, tx, ty] = similarity(lm, TEMPLATE);
  const det = a * a + b * b || 1;
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  const { data, width, height } = img;
  const at = (x: number, y: number, ch: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : data[(y * width + x) * 3 + ch]);
  for (let v = 0; v < size; v++) {
    for (let u = 0; u < size; u++) {
      const px = u - tx, py = v - ty;
      const x = (a * px + b * py) / det;
      const y = (-b * px + a * py) / det;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const fx = x - x0, fy = y - y0;
      for (let ch = 0; ch < 3; ch++) {
        out[ch * plane + v * size + u] =
          at(x0, y0, ch) * (1 - fx) * (1 - fy) + at(x0 + 1, y0, ch) * fx * (1 - fy) + at(x0, y0 + 1, ch) * (1 - fx) * fy + at(x0 + 1, y0 + 1, ch) * fx * fy;
      }
    }
  }
  return out;
}

export function normalize(v: ArrayLike<number>): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

/** Cosine similarity of two unit vectors. */
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Storage form of a vector: 128 little-endian float32 (512 bytes), base64 for the RPC. */
export function embeddingToBase64(v: Float32Array): string {
  if (v.length !== EMBEDDING_DIM) throw new Error("unexpected vector size");
  const buf = Buffer.alloc(EMBEDDING_DIM * 4);
  for (let i = 0; i < EMBEDDING_DIM; i++) buf.writeFloatLE(v[i], i * 4);
  return buf.toString("base64");
}

/** PostgREST returns bytea as "\x…" hex. Null for anything that is not a whole vector. */
export function embeddingFromDb(value: unknown): Float32Array | null {
  if (typeof value !== "string") return null;
  const buf = value.startsWith("\\x") ? Buffer.from(value.slice(2), "hex") : Buffer.from(value, "base64");
  if (buf.length !== EMBEDDING_DIM * 4) return null;
  const out = new Float32Array(EMBEDDING_DIM);
  for (let i = 0; i < EMBEDDING_DIM; i++) out[i] = buf.readFloatLE(i * 4);
  return out;
}
