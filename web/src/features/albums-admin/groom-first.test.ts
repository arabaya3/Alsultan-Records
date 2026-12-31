import { describe, expect, it } from "vitest";
import { groomFirst, leadingOrder } from "./reorder-merge";

/** «رفع صور العريس»: the groom photos lead the album; everything else keeps its order after them. */
describe("groom photos first", () => {
  it("puts a groom batch uploaded after other photos at the start, keeping the others' order", () => {
    // Album already has a, b, c; the groom batch g1, g2 was appended at the end by the upload.
    expect(leadingOrder(["a", "b", "c", "g1", "g2"], groomFirst([], ["g1", "g2"]))).toEqual(["g1", "g2", "a", "b", "c"]);
  });
  it("places a second groom batch after the earlier groom photos, before everything else", () => {
    const current = ["g1", "g2", "a", "b", "g3"];
    expect(leadingOrder(current, groomFirst(["g1", "g2"], ["g3"]))).toEqual(["g1", "g2", "g3", "a", "b"]);
  });
  it("groom first, then the rest uploaded normally: the rest stay after the groom photos", () => {
    expect(leadingOrder(["g1", "g2", "x", "y"], groomFirst([], ["g1", "g2"]))).toEqual(["g1", "g2", "x", "y"]);
  });
  it("ignores removed or unknown ids and duplicates", () => {
    expect(groomFirst(["g1", "gone"], ["g1", "g2"])).toEqual(["g1", "gone", "g2"]);
    expect(leadingOrder(["a", "g1", "g2"], ["g1", "gone", "g2", "g1"])).toEqual(["g1", "g2", "a"]);
  });
  it("changes nothing with no groom photos", () => {
    expect(leadingOrder(["a", "b"], [])).toEqual(["a", "b"]);
  });
});
