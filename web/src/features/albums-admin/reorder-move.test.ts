import { describe, expect, it } from "vitest";
import { moveToStart } from "./reorder-merge";

const it_ = (id: string) => ({ id, thumb: null, label: id });

describe("moveToStart", () => {
  it("puts the picked photos first in their current order and keeps the rest", () => {
    const order = ["a", "b", "c", "d", "e"].map(it_);
    expect(moveToStart(order, new Set(["d", "b"])).map((o) => o.id)).toEqual(["b", "d", "a", "c", "e"]);
  });
  it("changes nothing when nothing is picked", () => {
    const order = ["a", "b"].map(it_);
    expect(moveToStart(order, new Set()).map((o) => o.id)).toEqual(["a", "b"]);
  });
});
