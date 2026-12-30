import { describe, expect, it } from "vitest";
import { homeAlbumPicks } from "./gallery-model";

const list = ["n1", "n2", "n3", "n4", "n5"].map((id) => ({ id }));

describe("homeAlbumPicks", () => {
  it("uses the picks in their order, skipping ones not published", () => {
    expect(homeAlbumPicks(list, ["n4", "gone", "n2"], 4).map((a) => a.id)).toEqual(["n4", "n2"]);
  });
  it("never mixes in the newest, and caps at the limit", () => {
    expect(homeAlbumPicks(list, ["n5", "n4", "n3"], 2).map((a) => a.id)).toEqual(["n5", "n4"]);
  });
  it("falls back to the newest without picks", () => {
    expect(homeAlbumPicks(list, [], 3).map((a) => a.id)).toEqual(["n1", "n2", "n3"]);
    expect(homeAlbumPicks(list, ["n1"], 0)).toEqual([]);
  });
});
