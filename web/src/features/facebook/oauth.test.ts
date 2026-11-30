import { describe, expect, it } from "vitest";
import { authorizeUrl, keyShape, metaEnv, metaFailure, pageFromCode, PERMISSIONS, type MetaEnv } from "./oauth";

const M: MetaEnv = { appId: "app", appSecret: "secret", pageId: null };
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
const page = (id: string, tasks = ["CREATE_CONTENT"]) => ({ id, name: `p${id}`, access_token: `token-${id}`, tasks });

function meta(data: unknown[], fail?: "token") {
  return async (url: string) => {
    if (url.includes("oauth/access_token")) return fail === "token" ? new Response("{}", { status: 400 }) : ok({ access_token: "user-token" });
    return ok({ data });
  };
}

describe("Facebook connect", () => {
  it("stays off without both app keys", () => {
    expect(metaEnv({})).toBeNull();
    expect(metaEnv({ META_APP_ID: "a" })).toBeNull();
    expect(metaEnv({ META_APP_ID: "a", META_APP_SECRET: "s" })).toEqual({ appId: "a", appSecret: "s", pageId: null });
  });
  it("stray spaces, newlines and quotes around pasted keys are dropped", () => {
    expect(metaEnv({ META_APP_ID: " 123\n", META_APP_SECRET: '"abc"\n', META_PAGE_ID: " " })).toEqual({ appId: "123", appSecret: "abc", pageId: null });
    expect(metaEnv({ META_APP_ID: "1", META_APP_SECRET: "  " })).toBeNull();
  });
  it("the key log shows the secret's shape, never its value", () => {
    const s = "0123456789abcdef0123456789abcdef";
    const line = keyShape({ appId: "1", appSecret: s, pageId: null });
    expect(line).toBe("app_id=1 secret_length=32 secret_hex32=true");
    expect(line).not.toContain(s);
  });
  it("the login link carries state and the permissions, never the secret", () => {
    const u = authorizeUrl(M, "https://x/cb", "st");
    expect(u).toContain("state=st");
    expect(decodeURIComponent(u)).toContain(PERMISSIONS.join(","));
    expect(u).not.toContain("secret");
  });
  it("one page with posting rights is used", async () => {
    expect(await pageFromCode(meta([page("1")]), M, "r", "c")).toEqual({ ok: true, id: "1", name: "p1", token: "token-1" });
  });
  it("several pages need META_PAGE_ID, and that exact page is used", async () => {
    expect(await pageFromCode(meta([page("1"), page("2")]), M, "r", "c")).toEqual({ ok: false, reason: "many_pages" });
    expect(await pageFromCode(meta([page("1"), page("2")]), { ...M, pageId: "2" }, "r", "c")).toMatchObject({ ok: true, id: "2" });
    expect(await pageFromCode(meta([page("1")]), { ...M, pageId: "9" }, "r", "c")).toEqual({ ok: false, reason: "no_page" });
  });
  it("a business Page missing from the list is asked for by META_PAGE_ID, and needs its Page token", async () => {
    const withDirect = (p: unknown) => async (url: string) => {
      if (url.includes("oauth/access_token")) return ok({ access_token: "user-token" });
      if (url.includes("me/accounts")) return ok({ data: [] });
      return url.includes("/77?") ? ok(p) : new Response("{}", { status: 404 });
    };
    expect(await pageFromCode(withDirect(page("77")), { ...M, pageId: "77" }, "r", "c")).toEqual({ ok: true, id: "77", name: "p77", token: "token-77" });
    expect(await pageFromCode(withDirect({ id: "77", name: "x" }), { ...M, pageId: "77" }, "r", "c")).toEqual({ ok: false, reason: "no_page" });
    expect(await pageFromCode(withDirect(page("77")), { ...M, pageId: "88" }, "r", "c")).toEqual({ ok: false, reason: "no_page" });
  });
  it("no posting rights, no page, or a Meta error never connect", async () => {
    expect(await pageFromCode(meta([page("1", ["ANALYZE"])]), M, "r", "c")).toEqual({ ok: false, reason: "no_permission" });
    expect(await pageFromCode(meta([]), M, "r", "c")).toEqual({ ok: false, reason: "no_page" });
    expect(await pageFromCode(meta([], "token"), M, "r", "c")).toEqual({ ok: false, reason: "meta_error" });
  });
  it("a Meta refusal is logged without the secret, the code or a token", () => {
    const line = metaFailure("code_exchange", 400, { error: { message: "Error validating client secret.", type: "OAuthException", code: 1, error_subcode: 2 } });
    expect(line).toBe("[facebook-connect] code_exchange failed: http=400 type=OAuthException code=1 subcode=2 message=Error validating client secret.");
    expect(metaFailure("page_list", 500, null)).toContain("type=- code=- subcode=- message=-");
  });
});
