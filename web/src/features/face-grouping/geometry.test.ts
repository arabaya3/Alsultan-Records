import { describe, expect, it } from "vitest";
import { DET_SIZE, EMBEDDING_DIM, alignCrop, decodeYunet, embeddingFromDb, embeddingToBase64, iou, nms, normalize, similarity, usableFaces, type Detection, type YunetOutputs } from "./geometry";

function emptyOutputs(): Record<string, { data: Float32Array }> {
  const out: Record<string, { data: Float32Array }> = {};
  for (const s of [8, 16, 32]) {
    const n = (DET_SIZE / s) ** 2;
    out[`cls_${s}`] = { data: new Float32Array(n) };
    out[`obj_${s}`] = { data: new Float32Array(n) };
    out[`bbox_${s}`] = { data: new Float32Array(n * 4) };
    out[`kps_${s}`] = { data: new Float32Array(n * 10) };
  }
  return out;
}

describe("decodeYunet", () => {
  it("finds nothing in an empty output", () => {
    expect(decodeYunet(emptyOutputs() as YunetOutputs, 1, 0, 0)).toEqual([]);
  });

  it("maps a cell back to the pixels of the analysed region", () => {
    const out = emptyOutputs();
    const s = 16, cols = DET_SIZE / s, r = 5, c = 7, i = r * cols + c;
    out.cls_16.data[i] = 0.9;
    out.obj_16.data[i] = 0.9;
    out.bbox_16.data.set([0.5, 0.5, Math.log(4), Math.log(4)], i * 4); // centre of the cell, 64×64 in detector pixels
    const [f] = decodeYunet(out as YunetOutputs, 0.5, 100, 50); // region scaled by 0.5, starting at (100, 50)
    expect(f.score).toBeCloseTo(0.9, 5);
    expect(f.w).toBeCloseTo(128, 3);
    expect(f.h).toBeCloseTo(128, 3);
    expect(f.x + f.w / 2).toBeCloseTo(((c + 0.5) * s) / 0.5 + 100, 3);
    expect(f.y + f.h / 2).toBeCloseTo(((r + 0.5) * s) / 0.5 + 50, 3);
    expect(f.lm).toHaveLength(10);
  });

  it("rejects an output without the expected tensors", () => {
    expect(() => decodeYunet({} as YunetOutputs, 1, 0, 0)).toThrow(/detector output/);
  });
});

const det = (x: number, y: number, w: number, h: number, score: number): Detection => ({ x, y, w, h, score, lm: [] });

describe("nms / usableFaces", () => {
  it("keeps the surest of overlapping boxes and all separate ones", () => {
    const kept = nms([det(0, 0, 100, 100, 0.85), det(5, 5, 100, 100, 0.95), det(300, 300, 80, 80, 0.9)]);
    expect(kept.map((k) => k.score)).toEqual([0.95, 0.9]);
    expect(iou(det(0, 0, 10, 10, 1), det(20, 20, 10, 10, 1))).toBe(0);
  });

  it("drops faces that are too small or unsure, clips to the image, largest first", () => {
    const faces = usableFaces([det(10, 10, 20, 20, 0.99), det(-10, 0, 110, 100, 0.9), det(200, 200, 60, 60, 0.5), det(400, 100, 60, 60, 0.95)], { width: 800, height: 600 });
    expect(faces.map((f) => [f.x, f.w])).toEqual([[0, 100], [400, 60]]);
  });
});

describe("similarity / alignCrop", () => {
  it("recovers a rotation, scale and shift", () => {
    const src = [0, 0, 10, 0, 5, 5, 2, 9, 8, 9];
    const a = 1.5 * Math.cos(0.3), b = 1.5 * Math.sin(0.3);
    const dst = src.map((_, i) => (i % 2 === 0 ? a * src[i] - b * src[i + 1] + 7 : b * src[i - 1] + a * src[i] - 3));
    const t = similarity(src, dst);
    [a, b, 7, -3].forEach((v, i) => expect(t[i]).toBeCloseTo(v, 6));
  });

  it("samples the photo at the template's landmark positions", () => {
    // a flat grey photo: the crop is the same grey wherever the face is, and black outside the photo
    const img = { data: new Uint8Array(200 * 200 * 3).fill(120), width: 200, height: 200 };
    const lm = [70, 80, 130, 80, 100, 110, 75, 140, 125, 140];
    const crop = alignCrop(img, lm);
    expect(crop).toHaveLength(3 * 112 * 112);
    expect(crop[56 * 112 + 56]).toBeCloseTo(120, 3);
    const outside = alignCrop(img, lm.map((v) => v + 1000));
    expect(outside[56 * 112 + 56]).toBe(0);
  });
});

describe("vector storage", () => {
  it("round-trips through the database form and rejects anything else", () => {
    const v = normalize(Float32Array.from({ length: EMBEDDING_DIM }, (_, i) => Math.sin(i + 1)));
    const b64 = embeddingToBase64(v);
    expect(Buffer.from(b64, "base64")).toHaveLength(512);
    const back = embeddingFromDb(`\\x${Buffer.from(b64, "base64").toString("hex")}`)!;
    expect(Array.from(back)).toEqual(Array.from(v));
    expect(embeddingFromDb("\\x00ff")).toBeNull();
    expect(embeddingFromDb(null)).toBeNull();
    expect(() => embeddingToBase64(new Float32Array(3))).toThrow();
  });
});
