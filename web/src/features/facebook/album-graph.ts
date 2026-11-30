import { callWithin, GRAPH_VERSION, REQUEST_TIMEOUT_MS, type Fetch } from "./graph";

/**
 * Graph calls for a multi-photo Page POST (owner decision 2026-11-30). Meta refuses to create Page albums for apps
 * («(#3) Application does not have the capability», and the Page › Albums reference lists creating as not possible),
 * so the album goes up as one post with its photos:
 *   - POST /{page-id}/photos  multipart `source`, published=false  → { id }   (unpublished, attached to the post below)
 *   - POST /{page-id}/feed    message + attached_media[i]={"media_fbid":id} → { id }   (the post, photos in order)
 *   - GET  /{page-id}/posts?fields=id,message,permalink_url   (finds a post whose create response was lost)
 *   - GET  /{post-id}?fields=permalink_url
 * Same Page token and permission as the reels (pages_manage_posts). The token is passed per call and never logged or
 * returned.
 *
 * `base` is graph.facebook.com; tests point it at a local mock (only a localhost base is accepted, see graphBase).
 */
export type FbPost = { id: string; message?: string; permalink_url?: string };
export type FbAlbum = { id: string; name?: string; link?: string };

/** Uploading a photo takes longer than a JSON call. */
export const PHOTO_TIMEOUT_MS = 25_000;

export function graphBase(env: Record<string, string | undefined> = process.env): string {
  const o = env.META_GRAPH_BASE;
  if (o && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(o)) return o;
  return "https://graph.facebook.com";
}

export function albumGraph(f: Fetch, token: string, base = graphBase(), version = GRAPH_VERSION) {
  const g = `${base}/${version}`;
  const q = (o: Record<string, string>) => new URLSearchParams({ ...o, access_token: token });
  return {
    // ── Album mode (owner asked to try it again, 2026-11-30; Meta answered #3 to the first try) ──
    createAlbum: (pageId: string, name: string, message: string | null) =>
      callWithin<{ id: string }>(f, `${g}/${pageId}/albums`, { method: "POST", body: q({ name, ...(message ? { message } : {}) }) }, REQUEST_TIMEOUT_MS),
    findAlbum: async (pageId: string, name: string): Promise<FbAlbum | null> => {
      const r = await callWithin<{ data?: FbAlbum[] }>(f, `${g}/${pageId}/albums?${q({ fields: "id,name,link", limit: "100" })}`, { method: "GET" }, REQUEST_TIMEOUT_MS);
      return (r.data ?? []).find((a) => a.name === name) ?? null;
    },
    albumLink: async (albumId: string): Promise<string | null> => {
      const r = await callWithin<{ link?: string }>(f, `${g}/${albumId}?${q({ fields: "link" })}`, { method: "GET" }, REQUEST_TIMEOUT_MS);
      return typeof r.link === "string" ? r.link : null;
    },
    addPhoto: (albumId: string, jpeg: Buffer, filename: string) => {
      const body = new FormData();
      body.set("access_token", token);
      body.set("source", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), filename);
      return callWithin<{ id: string; post_id?: string }>(f, `${g}/${albumId}/photos`, { method: "POST", body }, PHOTO_TIMEOUT_MS);
    },
    // ── Post mode ──
    /** One photo, uploaded unpublished: it shows on the Page only as part of the post. */
    uploadPhoto: (pageId: string, jpeg: Buffer, filename: string) => {
      const body = new FormData();
      body.set("access_token", token);
      body.set("published", "false");
      body.set("source", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), filename);
      return callWithin<{ id: string }>(f, `${g}/${pageId}/photos`, { method: "POST", body }, PHOTO_TIMEOUT_MS);
    },
    createPost: (pageId: string, message: string, mediaIds: string[]) => {
      const body = q({ message });
      mediaIds.forEach((id, i) => body.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
      return callWithin<{ id: string }>(f, `${g}/${pageId}/feed`, { method: "POST", body }, REQUEST_TIMEOUT_MS);
    },
    findPost: async (pageId: string, message: string): Promise<FbPost | null> => {
      const r = await callWithin<{ data?: FbPost[] }>(f, `${g}/${pageId}/posts?${q({ fields: "id,message,permalink_url", limit: "25" })}`, { method: "GET" }, REQUEST_TIMEOUT_MS);
      return (r.data ?? []).find((p) => p.message === message) ?? null;
    },
    postLink: async (postId: string): Promise<string | null> => {
      const r = await callWithin<{ permalink_url?: string }>(f, `${g}/${postId}?${q({ fields: "permalink_url" })}`, { method: "GET" }, REQUEST_TIMEOUT_MS);
      return typeof r.permalink_url === "string" ? r.permalink_url : null;
    },
  };
}

export type AlbumGraph = ReturnType<typeof albumGraph>;
