import { GRAPH_VERSION, type Fetch } from "./graph";

/**
 * Facebook Login for the Page link. Pure apart from the injected fetch; the tokens stay on the server and go only into
 * Vault through public.meta_connect. Off until META_APP_ID and META_APP_SECRET are set.
 */
// business_management: without it, me/accounts leaves out Pages owned by a business portfolio (the studio's Page is).
export const PERMISSIONS = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "business_management"];

export type MetaEnv = { appId: string; appSecret: string; pageId: string | null };

/** Values pasted into Vercel often carry a stray space, newline or quotes; Meta then refuses the secret. */
const clean = (v: string | undefined) => (v ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").trim();

export function metaEnv(env: Record<string, string | undefined> = process.env): MetaEnv | null {
  const appId = clean(env.META_APP_ID);
  const appSecret = clean(env.META_APP_SECRET);
  if (!appId || !appSecret) return null;
  return { appId, appSecret, pageId: clean(env.META_PAGE_ID) || null };
}

/** The app keys' shape only, never the secret's value: a Meta app secret is 32 hex characters. */
export function keyShape(m: MetaEnv): string {
  return `app_id=${m.appId} secret_length=${m.appSecret.length} secret_hex32=${/^[0-9a-f]{32}$/i.test(m.appSecret)}`;
}

export function authorizeUrl(m: MetaEnv, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: m.appId, redirect_uri: redirectUri, state, response_type: "code", scope: PERMISSIONS.join(",") });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q}`;
}

export type PageChoice = { ok: true; id: string; name: string; token: string } | { ok: false; reason: "no_page" | "many_pages" | "no_permission" | "meta_error" };

type Account = { id: string; name: string; access_token?: string; tasks?: string[] };

const graph = (path: string, q: Record<string, string>) => `https://graph.facebook.com/${GRAPH_VERSION}/${path}?${new URLSearchParams(q)}`;

/**
 * Meta's refusal, reduced to fields that carry no secret: never the URL (it holds the code and the app secret) and
 * never a token. Logged so a failed link can be traced in the Vercel logs.
 */
export function metaFailure(step: string, status: number, body: unknown): string {
  const e = (body as { error?: Record<string, unknown> } | null)?.error ?? {};
  const pick = (k: string) => (typeof e[k] === "string" || typeof e[k] === "number" ? String(e[k]).slice(0, 300) : "-");
  return `[facebook-connect] ${step} failed: http=${status} type=${pick("type")} code=${pick("code")} subcode=${pick("error_subcode")} message=${pick("message")}`;
}

async function json(f: Fetch, url: string, step: string): Promise<Record<string, unknown> | null> {
  const r = await f(url, { method: "GET", cache: "no-store" });
  if (r.ok) return (await r.json()) as Record<string, unknown>;
  console.error(metaFailure(step, r.status, await r.json().catch(() => null)));
  return null;
}

/** Code → long-lived user token → the Page's token. A Page is used only if this person may post on it. */
export async function pageFromCode(f: Fetch, m: MetaEnv, redirectUri: string, code: string): Promise<PageChoice> {
  const short = await json(f, graph("oauth/access_token", { client_id: m.appId, client_secret: m.appSecret, redirect_uri: redirectUri, code }), "code_exchange");
  if (typeof short?.access_token !== "string") {
    console.error(`[facebook-connect] keys: ${keyShape(m)}`);
    return { ok: false, reason: "meta_error" };
  }
  const long = await json(f, graph("oauth/access_token", { grant_type: "fb_exchange_token", client_id: m.appId, client_secret: m.appSecret, fb_exchange_token: short.access_token }), "long_lived_token");
  if (typeof long?.access_token !== "string") return { ok: false, reason: "meta_error" };
  const accounts = await json(f, graph("me/accounts", { fields: "id,name,access_token,tasks", limit: "100", access_token: long.access_token }), "page_list");
  if (!Array.isArray(accounts?.data)) return { ok: false, reason: "meta_error" };
  const pages = accounts.data as Account[];
  const page = m.pageId ? pages.find((p) => p.id === m.pageId) : pages.length === 1 ? pages[0] : undefined;
  if (!page && m.pageId) {
    // A Page held by a business portfolio can be missing from me/accounts. Ask for that exact Page instead: Meta gives
    // its token only to someone who manages it, and posting still needs the granted pages_manage_posts, which Meta
    // checks on every post (the Page node has no tasks field to check here).
    const direct = await json(f, graph(m.pageId, { fields: "id,name,access_token", access_token: long.access_token }), "page_direct");
    if (direct?.id === m.pageId && typeof direct.name === "string" && typeof direct.access_token === "string") {
      return { ok: true, id: m.pageId, name: direct.name, token: direct.access_token };
    }
  }
  if (!page) {
    console.error(`[facebook-connect] page_pick failed: pages=${pages.length} page_id_set=${!!m.pageId}`);
    return { ok: false, reason: pages.length && !m.pageId ? "many_pages" : "no_page" };
  }
  if (!page.access_token || !page.tasks?.includes("CREATE_CONTENT")) return { ok: false, reason: "no_permission" };
  return { ok: true, id: page.id, name: page.name, token: page.access_token };
}

export const FAILURE_TEXT: Record<string, string> = {
  denied: "لم يكتمل الربط: أُلغي تسجيل الدخول في فيسبوك.",
  state: "انتهت صلاحية طلب الربط. أعد المحاولة.",
  no_page: "لم نجد الصفحة المطلوبة في هذا الحساب.",
  many_pages: "حسابك يدير أكثر من صفحة. اضبط META_PAGE_ID على Vercel ثم أعد الربط.",
  no_permission: "حسابك لا يملك صلاحية النشر على هذه الصفحة.",
  meta_error: "تعذّر الاتصال بفيسبوك. أعد المحاولة.",
  save: "تعذّر حفظ الربط. أعد المحاولة.",
};
