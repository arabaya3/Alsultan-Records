import { describe, expect, it } from "vitest";
import { albumSlug, readAlbumForm } from "./schema";
import { albumObjectPath, checkAlbumFile } from "./rules";

function fd(over: Record<string, string> = {}) {
  const f = new FormData();
  const base = { title: "عرس آل فلان", slug: "wedding-2026-07", source_label: "فيسبوك — ستوديو السلطان", source_url: "https://www.facebook.com/Sultan.Rec0rds2/photos", ...over };
  for (const [k, v] of Object.entries(base)) f.set(k, v);
  return f;
}

describe("readAlbumForm", () => {
  it("accepts a valid album and nulls empty optionals", () => {
    const r = readAlbumForm(fd({ event_date: "2026-07-13" }));
    expect(r.success).toBe(true);
    expect(r.data).toEqual({ title: "عرس آل فلان", event_date: "2026-07-13", description: null });
  });
  // Owner 2026-12-30: the form is only title, date and description. Slug, category, source and rights note are never
  // read from it, so an edit leaves the stored values unchanged (they are not in the update).
  it("reads only title, occasion date and description", () => {
    const r = readAlbumForm(fd({ category_id: "not-a-uuid", rights_note: "x" }));
    expect(r.success).toBe(true);
    expect(Object.keys(r.data!).sort()).toEqual(["description", "event_date", "title"]);
  });
  it("makes a valid album slug from the title, else from the date", () => {
    const ok = /^[a-z0-9][a-z0-9-]{1,79}$/;
    expect(albumSlug("عرس آل فلان", null)).toBe("ars-al-flan");
    expect(albumSlug("ع", "2026-12-30")).toBe("album-2026-12-30");
    expect(albumSlug("!!", null)).toMatch(ok);
    expect(albumSlug("عرس ".repeat(60), null)).toMatch(ok);
  });
  // Owner request 2026-10-28: an album added today for an occasion a year ago; the date stays optional.
  it.each(["2025-10-28", "2019-01-01", "2026-10-28", "2027-06-01"])("accepts any occasion date (%s): past, today or future", (d) => {
    expect(readAlbumForm(fd({ event_date: d })).data?.event_date).toBe(d);
  });
  it("leaves an empty occasion date empty (never today's date)", () => {
    expect(readAlbumForm(fd({ event_date: "" })).data?.event_date).toBeNull();
  });
  it("has no order field: the public order is the publish time, so a stale sort_order is never written", () => {
    const r = readAlbumForm(fd({ sort_order: "-500" }));
    expect(r.success).toBe(true);
    expect(r.data).not.toHaveProperty("sort_order");
    expect(r.data).not.toHaveProperty("published_at");
  });
  it.each([
    ["title", "x"],
    ["event_date", "13/07/2026"],
  ])("rejects %s=%s", (k, v) => {
    expect(readAlbumForm(fd({ [k]: v })).success).toBe(false);
  });
});

describe("album upload rules", () => {
  it("validates type and size", () => {
    expect(checkAlbumFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(checkAlbumFile({ type: "image/gif", size: 1000 })).not.toBeNull();
    expect(checkAlbumFile({ type: "image/heic", size: 1000 })).not.toBeNull();
    expect(checkAlbumFile({ type: "image/png", size: 0 })).not.toBeNull();
    expect(checkAlbumFile({ type: "image/png", size: 25 * 1024 ** 2 + 1 })).toBeNull(); // the old 25 MB wall is gone (0025)
    expect(checkAlbumFile({ type: "image/png", size: 50 * 1024 ** 2 + 1 })).not.toBeNull(); // project cap 50 MB
    expect(checkAlbumFile({ type: "image/x-canon-cr3", size: 30 * 1024 ** 2 })).toBeNull();
  });
  it("builds the storage path convention", () => {
    expect(albumObjectPath("a", "p", "image/webp")).toBe("albums/a/p/original.webp");
  });
});

describe("category form", () => {
  it("accepts a category; the album form no longer carries a category", async () => {
    const { readCategoryForm } = await import("./schema");
    const f = new FormData();
    f.set("title", "أعراس");
    f.set("slug", "weddings");
    f.set("is_published", "on");
    expect(readCategoryForm(f).data).toMatchObject({ slug: "weddings", is_published: true, sort_order: 100 });
    f.set("slug", "Bad");
    expect(readCategoryForm(f).success).toBe(false);
    expect(readAlbumForm(fd({ category_id: "" })).data).not.toHaveProperty("category_id");
  });
  it("computes sha256 like the server", async () => {
    const { fileSha256 } = await import("./rules");
    const { sha256Hex } = await import("@/features/photo-processing/core");
    const bytes = new TextEncoder().encode("sultan");
    expect(await fileSha256(new Blob([bytes]))).toBe(sha256Hex(bytes));
  });
});
