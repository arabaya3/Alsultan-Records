import { describe, expect, it } from "vitest";
import { normalize } from "@/features/face-grouping/geometry";
import { groupByAlbum, imageKind, matchSelfie, pickSelfieFace, SELFIE_MIN, type StoredFace } from "./match";

// Synthetic unit vectors only (no real faces): a base direction, and copies turned towards an orthogonal one by a
// chosen cosine.
const DIM = 128;
const axis = (i: number) => {
  const v = new Float32Array(DIM);
  v[i] = 1;
  return v;
};
/** unit vector with cosine `c` to axis(0), in the plane of axis(0) and axis(k) */
const at = (c: number, k = 1) => {
  const v = new Float32Array(DIM);
  v[0] = c;
  v[k] = Math.sqrt(1 - c * c);
  return normalize(v);
};
const selfie = axis(0);
const face = (albumId: string, photoId: string, e: Float32Array): StoredFace => ({ albumId, photoId, e });

describe("matchSelfie", () => {
  it("keeps faces at or above the bar and drops the rest", () => {
    const r = matchSelfie(selfie, [face("a", "p1", at(0.9)), face("a", "p2", at(SELFIE_MIN + 0.01)), face("a", "p3", at(SELFIE_MIN - 0.02)), face("a", "p4", axis(5))]);
    expect(r.map((m) => m.photoId)).toEqual(["p1", "p2"]);
  });

  it("the bar is conservative (not below the grouping link threshold)", () => {
    expect(SELFIE_MIN).toBeGreaterThanOrEqual(0.5);
  });

  it("ranks best first and returns one entry per photo (its best face)", () => {
    const r = matchSelfie(selfie, [face("a", "p1", at(0.7)), face("a", "p2", at(0.95)), face("a", "p1", at(0.8, 2))]);
    expect(r).toHaveLength(2);
    expect(r[0].photoId).toBe("p2");
    expect(r[1].photoId).toBe("p1");
    expect(r[1].score).toBeCloseTo(0.8, 5);
  });

  it("ignores vectors of another size and respects the limit", () => {
    const faces = [face("a", "bad", new Float32Array(64).fill(1)), ...Array.from({ length: 10 }, (_, i) => face("a", `p${i}`, at(0.6 + i * 0.03)))];
    const r = matchSelfie(selfie, faces, SELFIE_MIN, 3);
    expect(r.map((m) => m.photoId)).toEqual(["p9", "p8", "p7"]);
  });

  it("returns nothing for a stranger", () => {
    expect(matchSelfie(selfie, [face("a", "p1", at(0.3)), face("b", "p2", at(-0.9))])).toEqual([]);
  });
});

describe("groupByAlbum", () => {
  it("orders albums by their best photo and keeps photo order", () => {
    const m = matchSelfie(selfie, [face("a", "a1", at(0.7)), face("b", "b1", at(0.9)), face("a", "a2", at(0.8)), face("b", "b2", at(0.6))]);
    const g = groupByAlbum(m);
    expect(g.map((x) => x.albumId)).toEqual(["b", "a"]);
    expect(g[0].photos.map((p) => p.photoId)).toEqual(["b1", "b2"]);
    expect(g[1].photos.map((p) => p.photoId)).toEqual(["a2", "a1"]);
  });
});

describe("pickSelfieFace", () => {
  it("needs a face", () => expect(pickSelfieFace([])).toEqual({ ok: false, reason: "none" }));
  it("accepts one face, ignoring small background faces", () => {
    const r = pickSelfieFace([{ px: 300 }, { px: 60 }]);
    expect(r.ok && r.face.px).toBe(300);
  });
  it("refuses two faces of similar size", () => expect(pickSelfieFace([{ px: 300 }, { px: 200 }])).toEqual({ ok: false, reason: "many" }));
});

describe("imageKind", () => {
  it("recognises JPEG, PNG and WebP by their bytes", () => {
    expect(imageKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(imageKind(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(imageKind(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  });
  it("refuses anything else", () => {
    expect(imageKind(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(imageKind(new Uint8Array(0))).toBeNull();
  });
});
