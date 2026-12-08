import "server-only";
import path from "node:path";
import sharp from "sharp";
import type { InferenceSession } from "onnxruntime-node";
import { DET_SIZE, EMBEDDING_DIM, REC_SIZE, alignCrop, decodeYunet, nms, normalize, usableFaces, type Detection, type Rgb, type YunetOutputs } from "./geometry";

/**
 * Face detection + face vectors on the server (ONNX Runtime, CPU). The two model files ship with the app
 * (web/models/face; next.config.ts traces them into the functions that run the worker). Nothing is sent to another
 * service: the photo's display copy is read from our storage, analysed in this process, and only boxes and vectors
 * are written to the database.
 */
const MODEL_DIR = path.join(process.cwd(), "models", "face");
const DETECTOR = "face_detection_yunet_2023mar.onnx";
const RECOGNISER = "face_recognition_sface_2021dec.onnx";
/** The display copy is at most 1600 px; anything larger is reduced to this before analysis. */
const ANALYSE_MAX = 1600;

type Ort = typeof import("onnxruntime-node");
type Loaded = { ort: Ort; det: InferenceSession; rec: InferenceSession };
let loading: Promise<Loaded> | null = null;

/** One pair of sessions per server instance, created on first use. A failed load is retried on the next call. */
function load(): Promise<Loaded> {
  loading ??= (async () => {
    const ort = await import("onnxruntime-node");
    const options: InferenceSession.SessionOptions = { intraOpNumThreads: 2, interOpNumThreads: 1, graphOptimizationLevel: "all" };
    const [det, rec] = await Promise.all([
      ort.InferenceSession.create(path.join(MODEL_DIR, DETECTOR), options),
      ort.InferenceSession.create(path.join(MODEL_DIR, RECOGNISER), options),
    ]);
    return { ort, det, rec };
  })().catch((e) => {
    loading = null;
    throw new Error(`face model could not be loaded: ${e instanceof Error ? e.message : String(e)}`);
  });
  return loading;
}

export type AnalysedFace = {
  /** box in fractions of the photo */
  x: number; y: number; w: number; h: number;
  score: number;
  /** √area in analysed pixels */
  px: number;
  embedding: Float32Array;
};

async function decode(input: Buffer): Promise<Rgb> {
  const { data, info } = await sharp(input, { failOn: "error", limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: ANALYSE_MAX, height: ANALYSE_MAX, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error("unexpected pixel format");
  return { data, width: info.width, height: info.height };
}

/** Detect inside a region of the image, scaled to fit the detector's 640×640 input (top-left, rest stays black). */
async function detectRegion(m: Loaded, img: Rgb, x0: number, y0: number, w: number, h: number): Promise<Detection[]> {
  const scale = Math.min(DET_SIZE / w, DET_SIZE / h);
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));
  const small = await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 3 } })
    .extract({ left: x0, top: y0, width: w, height: h })
    .resize(nw, nh, { fit: "fill", kernel: "linear" })
    .raw()
    .toBuffer();
  const plane = DET_SIZE * DET_SIZE;
  const input = new Float32Array(3 * plane);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const s = (y * nw + x) * 3;
      const d = y * DET_SIZE + x;
      input[d] = small[s + 2]; // B
      input[plane + d] = small[s + 1]; // G
      input[2 * plane + d] = small[s]; // R
    }
  }
  const out = await m.det.run({ [m.det.inputNames[0]]: new m.ort.Tensor("float32", input, [1, 3, DET_SIZE, DET_SIZE]) });
  return decodeYunet(out as unknown as YunetOutputs, nw / w, x0, y0);
}

/**
 * Whole image once, then four overlapping quarters (60 % each) for the small faces of group photos. A face cut by a
 * quarter's inner edge is dropped there (the whole-image pass or another quarter has it complete).
 */
async function detect(m: Loaded, img: Rgb): Promise<Detection[]> {
  const faces = await detectRegion(m, img, 0, 0, img.width, img.height);
  if (Math.max(img.width, img.height) > 900) {
    const tw = Math.round(img.width * 0.6);
    const th = Math.round(img.height * 0.6);
    const edge = 4;
    for (const [tx, ty] of [[0, 0], [img.width - tw, 0], [0, img.height - th], [img.width - tw, img.height - th]] as const) {
      const found = await detectRegion(m, img, tx, ty, tw, th);
      faces.push(
        ...found.filter(
          (f) => (tx === 0 || f.x > tx + edge) && (ty === 0 || f.y > ty + edge) && (tx > 0 || f.x + f.w < tw - edge) && (ty > 0 || f.y + f.h < th - edge),
        ),
      );
    }
  }
  return nms(faces);
}

/** Faces of one photo (an encoded image: the display copy). An image without a usable face returns []. */
export async function analysePhoto(input: Buffer): Promise<AnalysedFace[]> {
  const m = await load();
  const img = await decode(input);
  const faces = usableFaces(await detect(m, img), img);
  const out: AnalysedFace[] = [];
  for (const f of faces) {
    const tensor = new m.ort.Tensor("float32", alignCrop(img, f.lm), [1, 3, REC_SIZE, REC_SIZE]);
    const res = await m.rec.run({ [m.rec.inputNames[0]]: tensor });
    const vec = res[m.rec.outputNames[0]].data as Float32Array;
    if (vec.length !== EMBEDDING_DIM) throw new Error("unexpected vector size");
    out.push({
      x: f.x / img.width,
      y: f.y / img.height,
      w: Math.min(1, f.w / img.width),
      h: Math.min(1, f.h / img.height),
      score: Math.min(1, f.score),
      px: Math.sqrt(f.w * f.h),
      embedding: normalize(vec),
    });
  }
  return out;
}
