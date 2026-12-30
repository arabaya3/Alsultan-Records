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

import { byTakenAt } from "./reorder-merge";

describe("byTakenAt", () => {
  it("orders dated photos oldest first and keeps undated ones after them in their order", () => {
    const order = [
      { id: "x", thumb: null, label: "x", takenAt: null },
      { id: "late", thumb: null, label: "l", takenAt: "2026-12-20T21:00:00" },
      { id: "y", thumb: null, label: "y" },
      { id: "early", thumb: null, label: "e", takenAt: "2026-12-20T17:00:00" },
    ];
    expect(byTakenAt(order).map((o) => o.id)).toEqual(["early", "late", "x", "y"]);
  });
});
