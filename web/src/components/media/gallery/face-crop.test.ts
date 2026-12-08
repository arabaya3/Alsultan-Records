import { describe, expect, it } from "vitest";
import { faceCrop } from "./FaceAvatar";

describe("faceCrop", () => {
  it("centres the face and fills the frame", () => {
    const c = faceCrop([0.4, 0.4, 0.2, 0.2], { width: 1000, height: 1000 }, 2);
    expect(c.width).toBeCloseTo(250);
    expect(c.height).toBeCloseTo(250);
    expect(c.left).toBeCloseTo(-75); // face centre (0.5 × 250 %) moved to the frame's centre (50 %)
    expect(c.top).toBeCloseTo(-75);
  });
  it("never shows outside the photo when the face is at an edge", () => {
    const c = faceCrop([0, 0, 0.1, 0.1], { width: 1000, height: 1000 }, 2);
    expect(c.left).toBeCloseTo(0);
    expect(c.top).toBeCloseTo(0);
    const far = faceCrop([0.9, 0.9, 0.1, 0.1], { width: 1000, height: 1000 }, 2);
    expect(far.left).toBeCloseTo(100 - far.width);
    expect(far.top).toBeCloseTo(100 - far.height);
  });
  it("always covers the frame, also for a huge face, a portrait photo or unknown sizes", () => {
    for (const photo of [{ width: 2496, height: 3744 }, { width: 6000, height: 4000 }, { width: null, height: null }]) {
      const c = faceCrop([0.1, 0.1, 0.8, 0.8], photo);
      expect(c.width).toBeGreaterThanOrEqual(100);
      expect(c.height).toBeGreaterThanOrEqual(100);
      expect(c.left).toBeLessThanOrEqual(0);
      expect(c.top).toBeLessThanOrEqual(0);
    }
  });
});
