import { describe, expect, it } from "vitest";
import { ipBytes, openMmdb } from "./mmdb";

const str = (s: string) => Buffer.concat([Buffer.from([0x40 | s.length]), Buffer.from(s)]);

/** Tiny IPv4 database: one node; 0.0.0.0/1 is «PS», 128.0.0.0/1 has no data. */
function fixture(): Buffer {
  const tree = Buffer.from([0, 0, 17, 0, 0, 1]); // left = node_count + 16 + 0 (data offset 0), right = node_count (empty)
  const data = Buffer.concat([Buffer.from([0xe1]), str("country"), Buffer.from([0xe1]), str("iso_code"), str("PS")]);
  const meta = Buffer.concat([
    Buffer.from([0xe3]),
    str("node_count"), Buffer.from([0xc1, 1]),
    str("record_size"), Buffer.from([0xa1, 24]),
    str("ip_version"), Buffer.from([0xa1, 4]),
  ]);
  return Buffer.concat([tree, Buffer.alloc(16), data, Buffer.from("\xab\xcd\xefMaxMind.com", "latin1"), meta]);
}

describe("mmdb", () => {
  it("reads the country code and returns null when there is none", () => {
    const r = openMmdb(fixture());
    expect(r.country("10.1.2.3")).toBe("PS");
    expect(r.country("200.1.2.3")).toBeNull();
    expect(r.country("not an ip")).toBeNull();
    expect(r.country("2001:db8::1")).toBeNull(); // IPv6 against an IPv4-only file
  });
  it("rejects a file that is not an MMDB", () => {
    expect(() => openMmdb(Buffer.from("hello"))).toThrow();
  });
  it("parses IPv4 and IPv6 text", () => {
    expect(ipBytes("1.2.3.4")).toEqual([1, 2, 3, 4]);
    expect(ipBytes("256.1.1.1")).toBeNull();
    expect(ipBytes("::1")).toEqual([...Array(15).fill(0), 1]);
    expect(ipBytes("::ffff:1.2.3.4")?.slice(10)).toEqual([255, 255, 1, 2, 3, 4]);
    expect(ipBytes("2001:db8::")?.slice(0, 4)).toEqual([0x20, 0x01, 0x0d, 0xb8]);
    expect(ipBytes("1::2::3")).toBeNull();
  });
});
