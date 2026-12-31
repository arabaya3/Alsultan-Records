import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/** QA helpers. LOCAL STACK ONLY: refuses to run against a non-local Supabase. */
export const BASE = process.env.BASE_URL ?? "http://localhost:3400";
export const SHOTS = path.resolve(__dirname, "../../../docs/screenshots");

function readEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  const file = path.resolve(__dirname, "../../.env.local");
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  return out;
}
export const E = readEnv();
const host = new URL(E.NEXT_PUBLIC_SUPABASE_URL).hostname;
if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`QA specs refuse non-local Supabase host ${host}`);
// Incident 2026-10-29: specs write fixtures, so they never run against the SHARED local project (alsultan-records,
// API :54321). Use an isolated stack (its own config.toml project_id and ports).
if (new URL(E.NEXT_PUBLIC_SUPABASE_URL).port === "54321") throw new Error("QA specs refuse the shared local Supabase (:54321)");

export const SB_URL = E.NEXT_PUBLIC_SUPABASE_URL;
export const PUB_KEY = E.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
/** Verification-only client (test code, local stack). Never shipped to the browser. */
export const db = createClient(SB_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

export const USERS = {
  owner: { email: "owner@dev.local", password: "DevOwner!2026" },
  admin: { email: "admin@dev.local", password: "DevAdmin!2026" },
  staff: { email: "staff@dev.local", password: "DevStaff!2026" },
  a: { email: "customer.a@dev.local", password: "DevCustA!2026" },
  b: { email: "customer.b@dev.local", password: "DevCustB!2026" },
} as const;
export type Who = keyof typeof USERS;

export const EV = {
  A1: "00000000-0000-4000-8000-0000000000e1",
  A2: "00000000-0000-4000-8000-0000000000e2",
  B1: "00000000-0000-4000-8000-0000000000e3",
  B2: "00000000-0000-4000-8000-0000000000e4",
};
export const QUOTE_A = "00000000-0000-4000-8000-0000000001c1";
export const CONTRACT_A = "00000000-0000-4000-8000-0000000001d1";
export const DOC_B = "00000000-0000-4000-8000-0000000001b1";

export function anon(): SupabaseClient {
  return createClient(SB_URL, PUB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function as(who: Who): Promise<SupabaseClient> {
  const c = anon();
  const { error } = await c.auth.signInWithPassword(USERS[who]);
  if (error) throw new Error(`login ${who}: ${error.message}`);
  return c;
}

export async function uiLogin(page: Page, who: Who, next = "/portal") {
  await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
  await page.locator("#email").fill(USERS[who].email);
  await page.locator("#password").fill(USERS[who].password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await page.waitForURL((u) => u.pathname.startsWith(next.split("?")[0]), { timeout: 60_000 });
}

export async function newLoggedIn(browser: Browser, who: Who, next: string, width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: width >= 1000 ? 1000 : 844 }, locale: "ar" });
  const page = await ctx.newPage();
  await uiLogin(page, who, next);
  return page;
}

/**
 * Known environment artifact: the production CSP contains `upgrade-insecure-requests`, so when the
 * prod build is served over plain http on localhost, the prefetch of the header's /portal link
 * (307 -> /login) is upgraded to https://localhost:3400 and fails with ERR_SSL_PROTOCOL_ERROR.
 * On a real https deployment this cannot happen. Everything else counts as a failure.
 */
export function isKnownLocalHttpsArtifact(text: string, url?: string) {
  return (url ?? "").startsWith("https://localhost:") || /ERR_SSL_PROTOCOL_ERROR/.test(text);
}

export function watchErrors(page: Page) {
  const errors: string[] = [];
  const known: string[] = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    (isKnownLocalHttpsArtifact(m.text()) ? known : errors).push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => {
    const t = `${r.failure()?.errorText} ${r.url()}`;
    // Aborted RSC prefetches / media range requests on navigation are benign.
    if (/ERR_ABORTED/.test(t)) return;
    (isKnownLocalHttpsArtifact(t, r.url()) ? known : errors).push(`requestfailed: ${t}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return { errors, known };
}

export async function overflowPx(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/** Runs SQL as postgres inside the LOCAL supabase db container (fixtures/verification only). */
/** Local db container of the ISOLATED stack under test (E2E_DB_CONTAINER, required). Incident 2026-10-29: tests never
 *  write to the shared local project, so there is no default and the shared container is refused explicitly. */
export const DB_CONTAINER = process.env.E2E_DB_CONTAINER ?? "";
const SHARED_DB_CONTAINERS = ["supabase_db_alsultan-records"];

export function psql(sql: string): string {
  if (!DB_CONTAINER) throw new Error("E2E_DB_CONTAINER is not set: name the isolated stack's db container");
  if (SHARED_DB_CONTAINERS.includes(DB_CONTAINER)) throw new Error(`refusing to write to the shared local database (${DB_CONTAINER})`);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
  return execFileSync("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], {
    input: sql,
    encoding: "utf8",
  }).trim();
}

/**
 * LOCAL fixture reset: puts the seeded [DEV] events' photo selection back to "nothing selected".
 * Two specs (portal, qa-portal C4) each submit — and therefore permanently lock — the selection of the same
 * seeded events; whichever ran second used to find it already locked. Snapshots stay immutable for every API
 * role (trigger album_snapshots_immutable); only this local superuser session skips triggers (replica mode),
 * exactly like `supabase db reset` would. Refuses anything but the seeded [DEV] events.
 */
export function resetSeedSelections(eventIds: string[]) {
  if (!eventIds.every((id) => /^00000000-0000-4000-8000-0000000000[0-9a-f]{2}$/.test(id))) throw new Error("seed events only");
  const ids = eventIds.map((id) => `'${id}'`).join(",");
  psql(`begin; set local session_replication_role = replica;
    delete from public.album_selection_snapshots where event_id in (${ids});
    delete from public.album_selections where event_id in (${ids});
    commit;`);
}

/** Mark the one-time site opening (SiteIntro) as already played in this context, for tests about the page itself. */
export async function skipSiteIntro(target: Page | import("@playwright/test").BrowserContext) {
  await target.addInitScript(() => { try { sessionStorage.setItem("sultan-intro-v1", "1"); } catch {} });
}

/**
 * Before a test deletes a published album straight from the database: hide it through the admin first. That action
 * expires the public albums cache, so later pages (and later specs) are never served a cached card or hero that
 * points at deleted rows. Albums are listed newest-published first (migration 0026), so a test album is always on
 * the home page while it is published.
 */
export async function hideAlbumViaAdmin(browser: Browser, albumId: string) {
  const st = (await db.from("photo_albums").select("is_published").eq("id", albumId).maybeSingle()).data;
  if (!st?.is_published) return;
  await withAdminBrowser(browser, async (b) => {
    const admin = await newLoggedIn(b, "owner", `/admin/albums/${albumId}`);
    try {
      await admin.getByTestId("album-unpublish").getByRole("button", { name: "إخفاء الألبوم" }).click();
      await admin.locator("dialog[open] [data-testid=confirm-yes]").click();
      await admin.getByTestId("album-publish").waitFor();
    } finally {
      await admin.close();
    }
  });
}

/**
 * Admin sign-in for fixtures. The app's session cookies are Secure: Chromium accepts them on plain-http localhost,
 * WebKit does not (docs/production-presentation.md). A public spec running on WebKit still needs the admin for its
 * setup, so anything other than Chromium gets a short-lived Chromium for that step; the spec itself stays on its browser.
 */
async function withAdminBrowser<T>(browser: Browser, fn: (b: Browser) => Promise<T>): Promise<T> {
  if (browser.browserType().name() === "chromium") return fn(browser);
  const own = await chromium.launch();
  try {
    return await fn(own);
  } finally {
    await own.close();
  }
}

/**
 * Public pages are cached for a day and refreshed by the admin's own saves (cache tags, src/lib/cache-tags.ts); the
 * timed refresh is only a safety net (the next Hebron midnight for offers and announcements). A fixture written
 * straight to the database therefore stays invisible to visitors until an admin save expires the tags. This does what
 * the owner's next save would do: it re-saves two admin forms UNCHANGED (process heading, home page) and saves a
 * throwaway HIDDEN announcement (removed straight after; never shown to visitors), which together expire nav, sections,
 * announcements, process steps, business settings and videos. (Until 2026-12-31 an unchanged save of the offers
 * heading did the announcements part; the offers admin was removed.)
 */
export async function refreshPublicCache(browser: Browser) {
  await withAdminBrowser(browser, async (b) => {
    const page = await newLoggedIn(b, "owner", "/admin/content/announcements/new");
    const marker = `[E2E] تحديث الكاش ${Date.now().toString(36)}`;
    const ann = page.getByTestId("announcement-form");
    await ann.locator('input[name="text"]').fill(marker);
    await ann.getByRole("button", { name: "حفظ مخفياً", exact: true }).click();
    await page.waitForURL(/\/admin\/content\/announcements\/[0-9a-f-]{36}/);
    await db.from("announcements").delete().eq("text", marker);
    for (const [url, id] of [
      ["/admin/content/process", "section-intro-process"],
      ["/admin/content/home", "home-form"],
    ]) {
      await page.goto(`${BASE}${url}`);
      const form = await reveal(page, id);
      await form.getByRole("button", { name: "حفظ" }).click();
      await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
      if (id === "home-form") await publishHomeDraft(page); // the home editor saves a draft (0048)
    }
    await page.context().close();
  });
}

/**
 * The albums counterpart of refreshPublicCache: an album written straight to the database reaches the public album
 * list after an admin save of an album. This re-saves that album's «بيانات الألبوم» form UNCHANGED (updateAlbum expires
 * the albums tag).
 */
export async function refreshAlbumsCache(browser: Browser, albumId: string) {
  await withAdminBrowser(browser, async (b) => {
    const page = await newLoggedIn(b, "owner", `/admin/albums/${albumId}`);
    const form = page.getByTestId("album-edit");
    await form.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
    await page.context().close();
  });
}

/**
 * Holds ACCESS EXCLUSIVE on one public table in a psql session of the ISOLATED db until release() is called: every
 * read of that table waits meanwhile. Used to keep a page rebuild in flight while an admin action — one that never
 * touches that table — runs to completion, so the «rebuild started before the save, finished after it» race can be
 * staged on purpose instead of hoped for.
 */
export async function lockTable(table: string): Promise<{ release: () => Promise<void>; waiting: () => number }> {
  if (!/^[a-z_]+$/.test(table)) throw new Error("table name");
  psql("select 1"); // psql's own guard: a named container, never the shared database
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { spawn } = require("node:child_process") as typeof import("node:child_process");
  const p = spawn("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (d: Buffer) => (out += String(d)));
  const closed = new Promise<void>((res) => p.on("close", () => res()));
  p.stdin.write(`begin;\nlock table public.${table} in access exclusive mode;\nselect 'holding';\n`);
  await expect.poll(() => out.includes("holding"), { timeout: 15_000 }).toBe(true);
  let released = false;
  return {
    release: async () => {
      if (released) return;
      released = true;
      p.stdin.write("commit;\n\\q\n");
      p.stdin.end();
      await closed;
    },
    /** Queries waiting for this lock right now: the rebuild's read of that table. */
    waiting: () =>
      Number(
        psql(
          `select count(*) from pg_stat_activity where wait_event_type = 'Lock' and state = 'active' and query ilike '%${table}%' and query not ilike '%pg_stat_activity%' and query not ilike '%lock table%'`,
        ),
      ),
  };
}

/**
 * Admin redesign: some forms open in a centred dialog («إضافة فيديو», «تعديل» of a menu link…).
 * Opens the dialog that holds the form `formTestId` (its opener is `${dialogTestId}-open`) when the form is not visible
 * yet, and returns the form. Pages without a dialog are unaffected.
 */
export async function reveal(page: Page, formTestId: string, dialogTestId = `${formTestId}-modal`) {
  const form = page.getByTestId(formTestId);
  const opener = page.getByTestId(`${dialogTestId}-open`).first();
  // A click that lands before hydration does nothing, so retry until the dialog shows the form.
  await expect(async () => {
    if (!(await form.isVisible()) && (await opener.count())) await opener.click();
    await expect(form).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  return form;
}

/** Opens a row's «⋯» actions menu (RowMenu) inside `row` (retried until it reports open: a pre-hydration click is lost). */
export async function openRowMenu(row: import("@playwright/test").Locator) {
  const button = row.locator("[data-testid$='-button'][aria-expanded], [data-testid='row-menu-button']").first();
  await expect(async () => {
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true", { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

/** The page address (slug) is automatic and hidden in the redesigned forms; specs that look rows up by a known slug
 *  set it on the hidden field before saving (the server still validates it like before). */
export async function setHiddenSlug(page: Page, slug: string) {
  await page.getByTestId("slug-auto").evaluate((el, v) => ((el as HTMLInputElement).value = v), slug);
}

/** The album upload panel lists only failed files; the rest sit under «كل الملفات». Open it (once) before acting on a row. */
export async function showAllUploads(page: Page): Promise<void> {
  const d = page.getByTestId("album-upload-details");
  await d.waitFor();
  if ((await d.getAttribute("open")) === null) await d.locator("summary").click();
}

/** The home editor saves a draft (migration 0048): press «انشر التعديلات» on the bar and confirm, as the owner does. */
export async function publishHomeDraft(page: Page): Promise<void> {
  const bar = page.getByTestId("home-draft-bar");
  await bar.waitFor();
  await bar.getByTestId("home-draft-publish").getByRole("button").click();
  await page.locator("dialog[open] [data-testid=confirm-yes]").click();
  await page.getByTestId("home-draft-none").waitFor();
}
