import { describe, expect, it } from "vitest";
import { postMessage, runAlbumPost, startedMode, type AlbumPatch, type AlbumPost } from "./album-core";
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
    createAlbum: async (page, name) => (calls.push(`create:${page}:${name}`), { id: "A1" }),
    findAlbum: async (page, name) => (calls.push(`findAlbum:${page}:${name}`), null),
    albumLink: async (id) => (calls.push(`albumLink:${id}`), `https://www.facebook.com/media/set/?set=a.${id}`),
    addPhoto: async (album, _jpeg, file) => (calls.push(`add:${album}:${file}`), { id: `F${++n}` }),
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

describe("runAlbumPost as an album (owner's choice)", () => {
  const album = (o: Partial<AlbumPost> = {}) => base({ message: "وصف", ...o });
  it("creates ONE album, stores its id before any photo, adds each photo once, then the link — and never posts", async () => {
    const f = fake();
    const r = await runAlbumPost(album(), f, "album");
    expect(f.calls).toEqual(["create:123:ألبوم تجريبي", "add:A1:p1.jpg", "add:A1:p2.jpg", "albumLink:A1"]);
    expect(r).toMatchObject({ status: "published", sent: 2, remaining: 0, url: "https://www.facebook.com/media/set/?set=a.A1" });
    const idSave = f.saves.findIndex((s) => s.fb_album_id === "A1");
    const firstPhotoSave = f.saves.findIndex((s) => s.done && Object.keys(s.done).length === 1);
    expect(idSave).toBeLessThan(firstPhotoSave);
    expect(f.saves[0]).toMatchObject({ attempts: 1, status: "creating" });
  });
  it("never creates a second album: a retry after a lost create response adopts the album found by name", async () => {
    const f = fake({ findAlbum: async () => ({ id: "A9", name: "ألبوم تجريبي" }) });
    await runAlbumPost(album({ attempts: 1 }), f, "album");
    expect(f.calls.filter((c) => c.startsWith("create"))).toEqual([]);
    expect(f.calls[0]).toBe("add:A9:p1.jpg");
  });
  it("resuming adds only the photos not on Facebook yet, into the same album", async () => {
    const f = fake();
    const r = await runAlbumPost(album({ status: "uploading", fb_album_id: "A1", done: { p1: "F0" } }), f, "album");
    expect(f.calls).toEqual(["add:A1:p2.jpg", "albumLink:A1"]);
    expect(r.status).toBe("published");
  });
  it("Meta refusing the album (#3) stays failed with its reason — no silent switch to a post", async () => {
    const f = fake({ createAlbum: async () => { throw new GraphError("Application does not have the capability to make this API call.", 400, 3, null); } });
    const r = await runAlbumPost(album(), f, "album");
    expect(r.status).toBe("failed");
    expect(r.error).toContain("رمز 3");
    expect(f.calls.some((c) => c.startsWith("post") || c.startsWith("photo") || c.startsWith("add"))).toBe(false);
  });
});

describe("startedMode", () => {
  it("nothing on Facebook yet → the owner's choice; an album id → album; uploaded photos without one → post", () => {
    expect(startedMode({ status: "creating", fb_album_id: null, done: {} })).toBeNull();
    expect(startedMode({ status: "failed", fb_album_id: null, done: {} })).toBeNull();
    expect(startedMode({ status: "uploading", fb_album_id: "A1", done: {} })).toBe("album");
    expect(startedMode({ status: "failed", fb_album_id: "A1", done: { p1: "F1" } })).toBe("album");
    expect(startedMode({ status: "creating", fb_album_id: null, done: { p1: "F1" } })).toBe("post");
  });
});

describe("postMessage", () => {
  it("is the album's title and description only — no site link for now", () => {
    expect(postMessage({ title: " خطوبة ليث ", description: " ميثلون " })).toBe("خطوبة ليث\nميثلون");
    expect(postMessage({ title: "خطوبة ليث", description: null })).toBe("خطوبة ليث");
  });
});
