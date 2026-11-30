import type { AlbumGraph } from "./album-graph";
import { PHOTO_TIMEOUT_MS } from "./album-graph";
import { GraphError } from "./graph";

/**
 * One run of «نشر على فيسبوك» for a site album (pure apart from the injected deps; table from migration 0035).
 * The album goes up as ONE multi-photo Page post (Meta no longer lets apps create Page albums; owner 2026-11-30):
 *   creating  → each selected photo not on Facebook yet is uploaded unpublished, saved one by one in `done`
 *             → when all are up: (look the post up by its text if an earlier send may have reached Meta) → the post
 *   published → the post id (kept in fb_album_id) and its link are stored
 * Every step is saved before the next request, so a retry never re-sends a recorded photo and never posts twice. The run
 * stops before the platform time limit and the owner presses «متابعة».
 */
/** A multi-photo post keeps a modest set; the post links to the whole album on the site. */
export const MAX_PHOTOS = 30;

/** The post's text: the album's own title and description, and the link to the album when it is public on the site. */
export function postMessage(a: { title: string; description: string | null; slug: string | null; is_published: boolean }, siteUrl: string): string {
  const lines = [a.title.trim()];
  if (a.description?.trim()) lines.push(a.description.trim());
  if (a.is_published && a.slug) lines.push("", `شاهدوا الألبوم كاملاً: ${siteUrl.replace(/\/$/, "")}/work/albums/${a.slug}`);
  return lines.join("\n");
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

export async function runAlbumPost(post: AlbumPost, d: AlbumDeps): Promise<RunResult> {
  const clock = d.clock ?? Date.now;
  const started = clock();
  const budget = d.budgetMs ?? 50_000;
  const p = { ...post, done: { ...post.done } };
  const remaining = () => p.photo_ids.filter((id) => !p.done[id]).length;
  const message = p.message?.trim() || p.title;
  let sent = 0;
  try {
    if (p.status !== "published") p.status = "creating";
    if (p.status === "creating") {
      for (const photoId of p.photo_ids) {
        if (p.done[photoId]) continue;
        if (clock() - started + PHOTO_TIMEOUT_MS > budget) break; // the next photo might not fit: «متابعة»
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
    const msg = e instanceof MissingPhoto ? "صورة مختارة لم تعد متاحة (حُذفت أو لم تجهز). أزلها من الاختيار ثم تابع." : errorText(e);
    await d.save({ status: "failed", last_error: msg }).catch(() => {});
    return { status: "failed", sent, remaining: remaining(), error: msg, url: p.fb_album_url };
  }
}

class MissingPhoto extends Error {}
