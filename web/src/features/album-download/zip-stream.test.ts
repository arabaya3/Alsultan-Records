import { describe, expect, it } from "vitest";
import { crc32 as nodeCrc32 } from "node:zlib";
import { ZipWriter, crc32, downloadLabel, partFileName, photoFileName, safeEntryName } from "./zip-stream";

/** Reads an archive back from its central directory, the way an unzipper does. */
function readZip(zip: Uint8Array) {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  expect(p + v.getUint32(end + 12, true)).toBe(end);
  const files: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), offset = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    expect(v.getUint32(offset, true)).toBe(0x04034b50);
    expect(v.getUint32(offset + 18, true)).toBe(size);
    const localName = v.getUint16(offset + 26, true);
    const data = zip.subarray(offset + 30 + localName, offset + 30 + localName + size);
    expect(crc32(data)).toBe(crc);
    files.push({ name, data });
    p += 46 + nameLen;
  }
  return files;
}
const join = (chunks: Uint8Array[]) => Buffer.concat(chunks);

describe("ZipWriter", () => {
  it("matches the platform CRC-32", () => {
    const data = new TextEncoder().encode("ستوديو وتسجيلات السلطان");
    expect(crc32(data)).toBe(nodeCrc32(data));
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("writes a readable archive piece by piece", () => {
    const z = new ZipWriter(new Date(Date.UTC(2026, 11, 8, 12, 0, 0)));
    const a = new Uint8Array(1000).map((_, i) => i % 251);
    const b = new TextEncoder().encode("ملاحظة");
    const chunks = [z.add("album-0001.webp", a), z.add("missing-photos.txt", b)];
    expect(z.count).toBe(2);
    expect(z.bytes).toBe(chunks[0].length + chunks[1].length);
    const files = readZip(join([...chunks, z.finish()]));
    expect(files.map((f) => f.name)).toEqual(["album-0001.webp", "missing-photos.txt"]);
    expect(Buffer.from(files[0].data).equals(Buffer.from(a))).toBe(true);
    expect(new TextDecoder().decode(files[1].data)).toBe("ملاحظة");
  });

  it("an empty archive is still valid, and repeated names do not collide", () => {
    expect(readZip(new ZipWriter().finish())).toEqual([]);
    const z = new ZipWriter();
    const out = join([z.add("a.webp", new Uint8Array([1])), z.add("A.webp", new Uint8Array([2])), z.finish()]);
    expect(readZip(out).map((f) => f.name)).toEqual(["a.webp", "A-2.webp"]);
  });

  it("never lets a path or a control character into a name", () => {
    expect(safeEntryName("../../etc/passwd")).toBe("-..-etc-passwd");
    expect(safeEntryName("a\u0000b\\c:d")).toBe("a-b-c-d");
    expect(safeEntryName("...")).toBe("file");
  });

  it("names photos by their place in the album and parts by their number", () => {
    const label = downloadLabel("hfl-zfaf-2026");
    expect(label).toBe("sultan-records-hfl-zfaf-2026");
    expect(photoFileName(label, 12, "image/webp")).toBe("sultan-records-hfl-zfaf-2026-0012.webp");
    expect(photoFileName(label, 965, "image/jpeg; charset=binary")).toBe("sultan-records-hfl-zfaf-2026-0965.jpg");
    expect(partFileName(label, 1)).toBe("sultan-records-hfl-zfaf-2026.zip");
    expect(partFileName(label, 3)).toBe("sultan-records-hfl-zfaf-2026-3.zip");
    expect(downloadLabel('x"/../y')).toBe("sultan-records-xy");
  });
});
