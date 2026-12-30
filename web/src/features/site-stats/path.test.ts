import { describe, expect, it } from "vitest";
import { BOT_UA, statPath } from "./path";

describe("statPath", () => {
  it("keeps the path, and the tab on /work only", () => {
    expect(statPath("/work/albums/some-album?x=1")).toBe("/work/albums/some-album");
    expect(statPath("/work?tab=videos&q=abc")).toBe("/work?tab=videos");
    expect(statPath("/")).toBe("/");
    expect(statPath("/book/")).toBe("/book");
  });
  it("does not count private or odd paths", () => {
    expect(statPath("/admin/albums")).toBeNull();
    expect(statPath("/portal")).toBeNull();
    expect(statPath("/p/abc/display")).toBeNull();
    expect(statPath("/<script>")).toBeNull();
  });
  it("knows common bots", () => {
    expect(BOT_UA.test("facebookexternalhit/1.1")).toBe(true);
    expect(BOT_UA.test("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari")).toBe(false);
  });
});
