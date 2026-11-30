import { describe, expect, it } from "vitest";
import { postMessage, runAlbumPost, type AlbumPatch, type AlbumPost } from "./album-core";
import type { AlbumGraph } from "./album-graph";
import { GraphError } from "./graph";

const base = (o: Partial<AlbumPost> = {}): AlbumPost => ({
  id: "row",
  status: "creating",
  page_id: "123",
  title: "ألبوم تجريبي",
  message: "ألبوم تجريبي\nوصف",
  photo_ids: ["p1", "p2"],
  done: {},
  fb_album_id: null,
  fb_album_url: null,
  attempts: 0,
  ...o,
});

function fake(over: Partial<AlbumGraph> = {}) {
  const calls: string[] = [];
  let n = 0;
  const graph: AlbumGraph = {
    uploadPhoto: async (page, _jpeg, file) => (calls.push(`photo:${page}:${file}`), { id: `F${++n}` }),
    createPost: async (page, message, ids) => (calls.push(`post:${page}:${message}:${ids.join(",")}`), { id: "123_P1" }),
    findPost: async (page) => (calls.push(`find:${page}`), null),
    postLink: async (id) => (calls.push(`link:${id}`), `https://www.facebook.com/x/posts/${id}`),
    ...over,
  };
  const saves: AlbumPatch[] = [];
  return { graph, calls, saves, save: async (p: AlbumPatch) => void saves.push(structuredClone(p)), photoJpeg: async () => Buffer.from([0xff, 0xd8]) };
}

describe("runAlbumPost (one multi-photo post)", () => {
  it("uploads each photo once, then makes ONE post with all of them in order, then stores its link", async () => {
    const f = fake();
    const r = await runAlbumPost(base(), f);
    expect(f.calls).toEqual(["photo:123:p1.jpg", "photo:123:p2.jpg", "post:123:ألبوم تجريبي\nوصف:F1,F2", "link:123_P1"]);
    expect(r).toMatchObject({ status: "published", sent: 2, remaining: 0, url: "https://www.facebook.com/x/posts/123_P1" });
    // every photo is durable before the post, and "a post was sent" is recorded before sending it
    const attemptSave = f.saves.findIndex((s) => s.attempts === 1);
    const secondPhotoSave = f.saves.findIndex((s) => s.done && Object.keys(s.done).length === 2);
    expect(secondPhotoSave).toBeGreaterThan(-1);
    expect(attemptSave).toBeGreaterThan(secondPhotoSave);
    expect(f.saves.at(-1)).toMatchObject({ status: "published", fb_album_id: "123_P1" });
  });

  it("never posts twice: a retry after a lost post response adopts the post found by its text", async () => {
    const f = fake({ findPost: async () => ({ id: "123_P9", message: "ألبوم تجريبي\nوصف", permalink_url: "https://www.facebook.com/p9" }) });
    const r = await runAlbumPost(base({ attempts: 1, done: { p1: "F1", p2: "F2" } }), f);
    expect(f.calls.filter((c) => c.startsWith("post") || c.startsWith("photo"))).toEqual([]);
    expect(r).toMatchObject({ status: "published", url: "https://www.facebook.com/p9" });
  });

  it("resuming uploads only the photos not on Facebook yet", async () => {
    const f = fake();
    const r = await runAlbumPost(base({ done: { p1: "F0" } }), f);
    expect(f.calls.slice(0, 2)).toEqual(["photo:123:p2.jpg", "post:123:ألبوم تجريبي\nوصف:F0,F1"]);
    expect(r.status).toBe("published");
  });

  it("stops before the time limit and leaves the rest for «متابعة» (no post yet)", async () => {
    let t = 0;
    const f = fake({ uploadPhoto: async () => ((t += 30_000), { id: "F1" }) });
    const r = await runAlbumPost(base(), { ...f, clock: () => t, budgetMs: 50_000 });
    expect(r).toMatchObject({ status: "creating", sent: 1, remaining: 1 });
    expect(f.calls.some((c) => c.startsWith("post"))).toBe(false);
  });

  it("a Meta error marks the run failed with a readable reason and keeps what was done", async () => {
    let i = 0;
    const f = fake({ uploadPhoto: async () => { if (++i === 2) throw new GraphError("bad", 400, 324, null); return { id: "F1" }; } });
    const r = await runAlbumPost(base(), f);
    expect(r).toMatchObject({ status: "failed", sent: 1, remaining: 1 });
    expect(r.error).toContain("324");
    expect(f.saves.at(-1)).toMatchObject({ status: "failed" });
  });

  it("a failed run picks up again without re-sending the uploaded photos", async () => {
    const f = fake();
    const r = await runAlbumPost(base({ status: "failed", done: { p1: "F7" } }), f);
    expect(f.calls.filter((c) => c.startsWith("photo"))).toEqual(["photo:123:p2.jpg"]);
    expect(r.status).toBe("published");
  });

  it("a lost token says to reconnect", async () => {
    const f = fake({ uploadPhoto: async () => { throw new GraphError("expired", 400, 190, null); } });
    expect((await runAlbumPost(base(), f)).error).toContain("أعد ربط الصفحة");
  });
});

describe("postMessage", () => {
  const a = { title: " خطوبة ليث ", description: " ميثلون ", slug: "laith", is_published: true };
  it("is the album's title and description, then the link to the public album", () => {
    expect(postMessage(a, "https://www.sultanrecords.online/")).toBe("خطوبة ليث\nميثلون\n\nشاهدوا الألبوم كاملاً: https://www.sultanrecords.online/work/albums/laith");
  });
  it("has no link when the album is not public on the site, and no empty description line", () => {
    expect(postMessage({ ...a, is_published: false, description: null }, "https://x")).toBe("خطوبة ليث");
  });
});
