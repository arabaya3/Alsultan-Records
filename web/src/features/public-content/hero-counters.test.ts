import { describe, expect, it } from "vitest";
import { heroCounter, heroCounterLabel } from "./hero-counters";

describe("heroCounter", () => {
  it("starts at the owner's number with nothing new", () => expect(heroCounter(12500, 340, 340)).toBe(12500));
  it("adds every item published after the start", () => expect(heroCounter(12500, 340, 343)).toBe(12503));
  it("goes back when a new item is hidden or deleted", () => {
    expect(heroCounter(4600, 20, 21)).toBe(4601);
    expect(heroCounter(4600, 20, 20)).toBe(4600);
  });
  it("never drops below the starting number when older items are removed", () => expect(heroCounter(4600, 20, 15)).toBe(4600));
  it("shows the owner's number when the count is unavailable or there is no baseline", () => {
    expect(heroCounter(12500, 340, null)).toBe(12500);
    expect(heroCounter(12500, null, 900)).toBe(12500);
  });
  it("no starting number → nothing", () => expect(heroCounter(null, 3, 9)).toBeNull());
});

describe("heroCounterLabel", () => {
  it("uses Western digits, separators and a trailing plus", () => {
    expect(heroCounterLabel(12500)).toBe("12,500+");
    expect(heroCounterLabel(4601)).toBe("4,601+");
  });
});
