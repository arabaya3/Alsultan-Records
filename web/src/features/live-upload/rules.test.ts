import path from "node:path";
import { describe, expect, it } from "vitest";
import { STABLE_MS, checkJpeg, classifyName, isAlbumFolderName, isDuplicate, isStable, liveOrder, liveQrUrl, normalizeLiveFolder, safeJoin, watermarkBox } from "./rules";

const root = path.resolve("/srv/live-inbox");
const token = "0123456789abcdef0123456789abcdef";

describe("classifyName", () => {
  it("accepts camera JPEG names", () => {
    for (const n of ["IMG_0001.JPG", "_MG_1234.jpg", "R6M2-0001.jpeg"]) expect(classifyName(n)).toBe("jpeg");
  });
  it("waits for partial uploads", () => {
    for (const n of ["IMG_0001.JPG.part", "a.filepart", "x.tmp"]) expect(classifyName(n)).toBe("partial");
  });
  it("ignores other types, hidden and odd names", () => {
    for (const n of ["IMG_0001.CR3", "clip.MP4", ".hidden.jpg", "a b.jpg", "../x.jpg", "x..jpg", "a/b.jpg", "a\\b.jpg", "x.jpg\0", ""]) expect(classifyName(n)).toBe("ignore");
  });
});

describe("safeJoin", () => {
  it("joins plain segments inside the root", () => {
    expect(safeJoin(root, token, "IMG_1.JPG")).toBe(path.join(root, token, "IMG_1.JPG"));
  });
  it("refuses traversal, separators and absolute segments", () => {
    expect(safeJoin(root, "..")).toBeNull();
    expect(safeJoin(root, token, "..")).toBeNull();
    expect(safeJoin(root, "../etc", "passwd")).toBeNull();
    expect(safeJoin(root, "a/b")).toBeNull();
    expect(safeJoin(root, "a\\b")).toBeNull();
    expect(safeJoin(root, "/etc")).toBeNull();
    expect(safeJoin(root, "")).toBeNull();
    expect(safeJoin(root, ".")).toBeNull();
  });
});

describe("isStable", () => {
  const now = 1_000_000;
  const st = { size: 100, mtimeMs: now - STABLE_MS - 1, isFile: true, isSymlink: false };
  it("needs a quiet, non-empty regular file with the same size as last seen", () => {
    expect(isStable(st, now, 100)).toBe(true);
    expect(isStable(st, now)).toBe(true);
    expect(isStable(st, now, 50)).toBe(false);
    expect(isStable({ ...st, mtimeMs: now - 1000 }, now, 100)).toBe(false);
    expect(isStable({ ...st, size: 0 }, now, 0)).toBe(false);
    expect(isStable({ ...st, isSymlink: true }, now, 100)).toBe(false);
    expect(isStable({ ...st, isFile: false }, now, 100)).toBe(false);
  });
});

describe("checkJpeg", () => {
  const jpeg = (n: number, end = true) => {
    const b = new Uint8Array(n);
    b.set([0xff, 0xd8, 0xff, 0xe1]);
    if (end) b.set([0xff, 0xd9], n - 2);
    return b;
  };
  it("accepts a whole JPEG", () => expect(checkJpeg(jpeg(1000), 10_000)).toEqual({ ok: true }));
  it("accepts EOI followed by padding", () => {
    const b = jpeg(1000, false);
    b.set([0xff, 0xd9], 990);
    expect(checkJpeg(b, 10_000).ok).toBe(true);
  });
  it("waits for a cut file (no EOI), does not drop it", () => expect(checkJpeg(jpeg(1000, false), 10_000)).toMatchObject({ ok: false, permanent: false }));
  it("rejects other content, tiny and oversized files", () => {
    const png = new Uint8Array(1000);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    expect(checkJpeg(png, 10_000)).toMatchObject({ ok: false, permanent: true });
    expect(checkJpeg(jpeg(10), 10_000)).toMatchObject({ ok: false, permanent: true });
    expect(checkJpeg(jpeg(20_000), 10_000)).toMatchObject({ ok: false, permanent: true });
  });
});

describe("dedupe", () => {
  it("matches sha256 case-insensitively", () => {
    const sha = "ab".repeat(32);
    expect(isDuplicate(sha.toUpperCase(), new Set([sha]))).toBe(true);
    expect(isDuplicate("cd".repeat(32), new Set([sha]))).toBe(false);
  });
});

describe("liveQrUrl / liveOrder", () => {
  it("points at the album page with the selfie panel open", () => {
    expect(liveQrUrl("https://example.com/", "wedding-a")).toBe("https://example.com/work/albums/wedding-a?selfie=1");
  });
  it("orders newest first only while live", () => {
    const rows = [
      { id: "a", sort_order: 10 },
      { id: "b", sort_order: 30 },
      { id: "c", sort_order: 20 },
    ];
    expect(liveOrder(rows, false).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(liveOrder(rows, true).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
});

describe("short folder name", () => {
  it("accepts simple latin names, lower-cased", () => {
    expect(normalizeLiveFolder(" Wedding ")).toBe("wedding");
    expect(normalizeLiveFolder("ahmad-2027")).toBe("ahmad-2027");
  });
  it("rejects empty, too short, too long, separators and Arabic", () => {
    for (const v of ["", "a", "-x", "a b", "a/b", "../x", "زفاف", "x".repeat(32), "a_b"]) expect(normalizeLiveFolder(v)).toBeNull();
  });
  it("can never collide with a live_token", () => {
    expect(normalizeLiveFolder(token)).toBeNull();
    expect(isAlbumFolderName(token)).toBe(true);
    expect(isAlbumFolderName("wedding")).toBe(true);
    expect(isAlbumFolderName("..")).toBe(false);
  });
});

describe("watermarkBox", () => {
  it("puts the logo top-right, sized from the shorter side", () => {
    const p = watermarkBox(4000, 6000, 1400, 1171);
    expect(p.width).toBe(520);
    expect(p.height).toBe(435);
    expect(p.top).toBe(48);
    expect(p.left).toBe(4000 - 520 - 48);
    const l = watermarkBox(6000, 4000, 1400, 1171);
    expect(l.width).toBe(520);
    expect(l.left).toBe(6000 - 520 - 48);
  });
  it("stays inside tiny images", () => {
    const t = watermarkBox(10, 10, 1400, 1171);
    expect(t.left + t.width).toBeLessThanOrEqual(10);
    expect(t.top + t.height).toBeLessThanOrEqual(10);
  });
});
