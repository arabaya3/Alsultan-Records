import type { AlbumGraph } from "./album-graph";
import { PHOTO_TIMEOUT_MS } from "./album-graph";
import { GraphError } from "./graph";

/**
 * One run of «نشر على فيسبوك» for a site album (pure apart from the injected deps; table from migration 0035). The owner
 * picks the shape before anything is sent (2026-11-30):
 *   «ألبوم» (album): creating → (look the album up by name if an earlier create may have reached Meta) → create →
 *            store its id → uploading: each photo added, saved one by one → published (album link). Meta answered
 *            «(#3) Application does not have the capability» to the first try; the owner wants to try it again.
 *   «منشور» (post): creating: each photo uploaded unpublished, saved one by one in `done` → (look the post up by its
 *            text if an earlier send may have reached Meta) → ONE post with all of them → published (post id kept in
 *            fb_album_id, post link).
 * Every step is saved before the next request, so a retry never re-sends a recorded photo and never creates a second
 * album or post. The run stops before the platform time limit and the owner presses «متابعة».
 */
export type PostMode = "album" | "post";

/** Photos per run: an album takes more; a multi-photo post keeps a modest set. */
export const MAX_PHOTOS: Record<PostMode, number> = { album: 100, post: 30 };

/** The shape a started row is in; null while nothing is on Facebook yet (the owner's choice applies then). */
export function startedMode(row: { status: string; fb_album_id: string | null; done: Record<string, string> | null }): PostMode | null {
  if (row.status === "published") return null;
  if (row.status === "uploading" || row.fb_album_id) return "album";
  if (Object.keys(row.done ?? {}).length) return "post";
  return null;
}

/** The post's text: the album's own title and its description. No site link for now (owner 2026-11-30). */
export function postMessage(a: { title: string; description: string | null }): string {
  return [a.title.trim(), a.description?.trim()].filter(Boolean).join("\n");
}

export type AlbumPost = {
  id: string;
  status: "creating" | "uploading" | "published" | "failed";
  page_id: string;
  title: string;
  message: string | null;
  photo_ids: string[];
  done: Record<string, string>;
  fb_album_id: string | null;
  fb_album_url: string | null;
  attempts: number;
};

export type AlbumPatch = Partial<Pick<AlbumPost, "status" | "done" | "fb_album_id" | "fb_album_url" | "attempts">> & {
  last_error?: string | null;
  published_at?: string;
};

export type AlbumDeps = {
  graph: AlbumGraph;
  /** The photo as JPEG (from its display web copy); null if it is gone or unreadable. */
  photoJpeg: (photoId: string) => Promise<Buffer | null>;
  save: (patch: AlbumPatch) => Promise<void>;
  clock?: () => number;
  /** Wall time this run may use (the server action's limit minus a margin). */
  budgetMs?: number;
};

export type RunResult = { status: AlbumPost["status"]; sent: number; remaining: number; error: string | null; url: string | null };

export function errorText(e: unknown): string {
  if (e instanceof GraphError) {
    if (e.authLost) return `فيسبوك رفض الصلاحية (رمز ${e.code ?? e.status}). أعد ربط الصفحة من الإعدادات.`;
    if (e.transient) return `فيسبوك لم يستجب الآن (رمز ${e.code ?? e.status}). اضغط «متابعة» بعد قليل.`;
    return `رفض فيسبوك الطلب (رمز ${e.code ?? e.status}): ${e.message}`.slice(0, 400);
  }
  return "تعذّر إكمال النشر. اضغط «متابعة» للمحاولة مجدداً.";
}

export async function runAlbumPost(post: AlbumPost, d: AlbumDeps, mode: PostMode = "post"): Promise<RunResult> {
  return mode === "album" ? runAsAlbum(post, d) : runAsPost(post, d);
}

function setup(post: AlbumPost, d: AlbumDeps) {
  const clock = d.clock ?? Date.now;
  const started = clock();
  const budget = d.budgetMs ?? 50_000;
  const p = { ...post, done: { ...post.done } };
  return {
    p,
    clock,
    remaining: () => p.photo_ids.filter((id) => !p.done[id]).length,
    // the next photo might not fit in this run: «متابعة»
    outOfTime: () => clock() - started + PHOTO_TIMEOUT_MS > budget,
  };
}

async function runAsAlbum(post: AlbumPost, d: AlbumDeps): Promise<RunResult> {
  const { p, clock, remaining, outOfTime } = setup(post, d);
  let sent = 0;
  try {
    if (p.status === "failed") p.status = p.fb_album_id ? "uploading" : "creating";
    if (p.status === "creating") {
      let albumId: string | null = null;
      // An earlier create may have reached Meta with its answer lost: adopt that album instead of making a second one.
      if (p.attempts > 0) albumId = (await d.graph.findAlbum(p.page_id, p.title))?.id ?? null;
      if (!albumId) {
        p.attempts += 1;
        await d.save({ attempts: p.attempts, status: "creating", last_error: null });
        albumId = (await d.graph.createAlbum(p.page_id, p.title, p.message)).id;
      }
      p.fb_album_id = albumId;
      p.status = "uploading";
      await d.save({ fb_album_id: albumId, status: "uploading", last_error: null });
    }
    if (p.status === "uploading") {
      for (const photoId of p.photo_ids) {
        if (p.done[photoId]) continue;
        if (outOfTime()) break;
        const jpeg = await d.photoJpeg(photoId);
        if (!jpeg) throw new MissingPhoto();
        p.done[photoId] = (await d.graph.addPhoto(p.fb_album_id!, jpeg, `${photoId}.jpg`)).id;
        sent++;
        await d.save({ done: p.done, last_error: null });
      }
      if (!remaining()) {
        const url = (await d.graph.albumLink(p.fb_album_id!).catch(() => null)) ?? `https://www.facebook.com/${p.fb_album_id}`;
        p.status = "published";
        p.fb_album_url = url;
        await d.save({ status: "published", fb_album_url: url, published_at: new Date(clock()).toISOString(), last_error: null });
      }
    }
    return { status: p.status, sent, remaining: remaining(), error: null, url: p.fb_album_url };
  } catch (e) {
    return failed(e, p, sent, remaining(), d);
  }
}

async function runAsPost(post: AlbumPost, d: AlbumDeps): Promise<RunResult> {
  const { p, clock, remaining, outOfTime } = setup(post, d);
  const message = p.message?.trim() || p.title;
  let sent = 0;
  try {
    if (p.status !== "published") p.status = "creating";
    if (p.status === "creating") {
      for (const photoId of p.photo_ids) {
        if (p.done[photoId]) continue;
        if (outOfTime()) break;
        const jpeg = await d.photoJpeg(photoId);
        if (!jpeg) throw new MissingPhoto();
        p.done[photoId] = (await d.graph.uploadPhoto(p.page_id, jpeg, `${photoId}.jpg`)).id;
        sent++;
        await d.save({ done: p.done, status: "creating", last_error: null });
      }
      if (!remaining()) {
        let postId: string | null = null;
        let url: string | null = null;
        // An earlier send may have reached Meta with its answer lost: adopt that post instead of making a second one.
        if (p.attempts > 0) {
          const found = await d.graph.findPost(p.page_id, message);
          if (found) {
            postId = found.id;
            url = found.permalink_url ?? null;
          }
        }
        if (!postId) {
          p.attempts += 1;
          await d.save({ attempts: p.attempts, last_error: null });
          postId = (await d.graph.createPost(p.page_id, message, p.photo_ids.map((id) => p.done[id]))).id;
        }
        url ??= (await d.graph.postLink(postId).catch(() => null)) ?? `https://www.facebook.com/${postId}`;
        p.status = "published";
        p.fb_album_id = postId;
        p.fb_album_url = url;
        await d.save({ status: "published", fb_album_id: postId, fb_album_url: url, published_at: new Date(clock()).toISOString(), last_error: null });
      }
    }
    return { status: p.status, sent, remaining: remaining(), error: null, url: p.fb_album_url };
  } catch (e) {
    return failed(e, p, sent, remaining(), d);
  }
}

async function failed(e: unknown, p: AlbumPost, sent: number, remaining: number, d: AlbumDeps): Promise<RunResult> {
  const msg = e instanceof MissingPhoto ? "صورة مختارة لم تعد متاحة (حُذفت أو لم تجهز). أزلها من الاختيار ثم تابع." : errorText(e);
  await d.save({ status: "failed", last_error: msg }).catch(() => {});
  return { status: "failed", sent, remaining, error: msg, url: p.fb_album_url };
}

class MissingPhoto extends Error {}
