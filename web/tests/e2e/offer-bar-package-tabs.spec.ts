import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { BASE, db, overflowPx, refreshPublicCache, skipSiteIntro } from "./qa-helpers";

/**
 * Offer bar (time-limited offers under the header, gone when they end) and the packages page as tabs (one group at a
 * time, deep links open the right tab, an active offer is named on its package's card).
 *   BASE_URL=http://localhost:3600 npx playwright test offer-bar-package-tabs --project=chromium --project=mobile
 * Fixtures via the SECRET key, then refreshPublicCache (the owner's next admin save does the same); removed afterwards.
 * Relies on the seeded packages (scripts/seed-packages.mjs): four groups, «men-hall» in the second.
 */
test.describe.configure({ mode: "serial", timeout: 300_000 });

const day = (offset: number) => {
  const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const d = new Date(`${t}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const P = "e2e-bar";
const PKG = "men-hall";
const A = { slug: `${P}-first`, title: "عرض الشريط الأول", status: "published", currency: "ILS", starts_on: day(-1), ends_on: day(7), pinned_home: true, sort_order: 1 };
const B = { slug: `${P}-second`, title: "عرض الشريط الثاني", status: "published", currency: "ILS", starts_on: null, ends_on: day(20), pinned_home: false, sort_order: 2 };
let groups: string[] = [];

const bar = (p: Page) => p.locator("[data-offer-bar]");
const headerOffers = (p: Page) => p.locator("header nav[aria-label='القائمة الرئيسية'] a[href='/offers']");
async function mobileMenuHrefs(p: Page) {
  await p.getByRole("button", { name: "فتح القائمة" }).click();
  const hrefs = await p.getByRole("dialog", { name: "القائمة" }).locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  await p.keyboard.press("Escape");
  return hrefs;
}

test.beforeAll(async ({ browser }) => {
  await db.from("offers").delete().like("slug", `${P}-%`);
  const pkg = (await db.from("packages").select("id").eq("slug", PKG).single()).data;
  expect(pkg, `seeded package ${PKG}`).toBeTruthy();
  const { error } = await db.from("offers").insert([{ ...A, package_id: pkg!.id }, B]);
  expect(error).toBeNull();
  // Groups in owner order (first package of each group), as the page builds them.
  const rows = (await db.from("packages").select("group_label, sort_order").eq("status", "published").order("sort_order")).data ?? [];
  groups = [...new Set(rows.map((r) => r.group_label ?? "بكجات أخرى"))];
  await refreshPublicCache(browser);
});

test.afterAll(async ({ browser }) => {
  await db.from("offers").delete().like("slug", `${P}-%`);
  await refreshPublicCache(browser); // later specs must not see the bar
});

test("offer bar: under the header on the public pages (the home page shows the carousel instead), names the first offer and its end date, links to it", async ({ page }) => {
  await skipSiteIntro(page);
  for (const path of ["/packages", "/work", "/about"]) {
    await page.goto(`${BASE}${path}`);
    await expect(bar(page), path).toBeVisible();
    // Directly after the site header, never inside it.
    expect(await page.evaluate(() => document.querySelector("header.site-header-flow")?.nextElementSibling?.hasAttribute("data-offer-bar")), path).toBe(true);
  }
  const first = bar(page).locator(`[data-offer-bar-link="${A.slug}"]`);
  await expect(first).toContainText(A.title);
  await expect(first.locator("[data-offer-bar-ends]")).toContainText("ينتهي");
  await expect(bar(page).locator("a[href='/offers']")).toHaveCount(0); // no «كل العروض» link in the bar (owner request); the header link lists them
  await first.click();
  await expect(page).toHaveURL(new RegExp(`/offers/${A.slug}$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(A.title);
});

test("home: «عروض التصوير» strip under the hero (no top bar there): one offer at a time, the next every 3 s, the link follows it, back to the first", async ({ page }) => {
  await skipSiteIntro(page);
  await page.goto(`${BASE}/`);
  await expect(bar(page)).toHaveCount(0);
  const c = page.locator("[data-offer-carousel]");
  await expect(c).toBeVisible();
  // Right after the hero, before the first section.
  expect(
    await c.evaluate((el) => {
      const hero = document.querySelector("[data-home-hero]");
      return !!hero && (hero.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) > 0;
    }),
  ).toBe(true);
  await expect(c).toContainText("عروض التصوير");
  await expect(c.getByRole("button")).toHaveCount(0); // owner design: no arrows, no dots
  await expect(c.locator("[data-offer-carousel-link]")).toHaveCount(1); // one offer on screen
  await expect(c.locator(`[data-offer-slide="${A.slug}"]`)).toContainText(A.title);
  await expect(c.locator(`[data-offer-slide="${A.slug}"] [data-offer-badge]`)).toHaveText("لفترة محدودة");
  await expect(c.locator(`[data-offer-carousel-link="${A.slug}"]`)).toHaveAttribute("href", `/offers/${A.slug}`);
  await expect(c.locator(`[data-offer-carousel-link="${A.slug}"]`)).toHaveText("تفاصيل العرض");
  // Every 3 s through every active offer, then back to the first; the link always opens the offer on screen.
  const n = ((await (await fetch(`${BASE}/offers`)).text()).match(/data-offer-card="/g) ?? []).length;
  expect(n).toBeGreaterThanOrEqual(2);
  const current = async () => (await c.locator("[data-offer-slide]").last().getAttribute("data-offer-slide"))!;
  const t0 = Date.now();
  let last = A.slug;
  for (let k = 0; k < n; k++) {
    await expect.poll(current, { timeout: 5_000 }).not.toBe(last);
    last = await current();
    await expect(c.locator(`[data-offer-carousel-link="${last}"]`)).toHaveAttribute("href", `/offers/${last}`);
  }
  expect(last).toBe(A.slug); // after the last one, the first again
  const per = (Date.now() - t0) / n;
  expect(per).toBeGreaterThan(2_400);
  expect(per).toBeLessThan(4_200);
  await c.hover(); // paused, so the click lands on the offer that is on screen
  const cur = await current();
  await c.locator(`[data-offer-carousel-link="${cur}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/offers/${cur}$`));
});

test("home strip: text only, as in the design (no offer image in the strip)", async ({ browser }) => {
  const albums = ((await (await fetch(`${BASE}/api/hero-slides`)).json()) as { albums: { slug: string }[] }).albums;
  const ids = ((await (await fetch(`${BASE}/api/hero-slides?album=${albums[0].slug}`)).json()) as { ids: string[] }).ids;
  expect(ids.length).toBeGreaterThan(0);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    expect((await db.from("offers").update({ image_photo_id: ids[0] }).eq("slug", A.slug)).error).toBeNull();
    await refreshPublicCache(browser);
    const page = await ctx.newPage();
    await skipSiteIntro(page);
    await page.goto(`${BASE}/`);
    await expect(page.locator(`[data-offer-carousel] [data-offer-slide="${A.slug}"]`)).toBeVisible();
    await expect(page.locator("[data-offer-carousel] img")).toHaveCount(0);
  } finally {
    await db.from("offers").update({ image_photo_id: null }).eq("slug", A.slug);
    await refreshPublicCache(browser);
    await ctx.close();
  }
});

test("header «العروض» link is shown while an offer is active (desktop and mobile menu)", async ({ page, browser }) => {
  await skipSiteIntro(page);
  await page.goto(`${BASE}/`);
  await expect(headerOffers(page).first()).toBeVisible(); // desktop nav (the mobile menu holds its own copy)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const m = await ctx.newPage();
  await skipSiteIntro(m);
  await m.goto(`${BASE}/`);
  expect(await mobileMenuHrefs(m)).toContain("/offers");
  await ctx.close();
});

test("packages: one tab per group, the first open; clicking and the keyboard switch groups; panels not shown are hidden", async ({ page }) => {
  await page.goto(`${BASE}/packages`);
  const tabs = page.getByRole("tablist", { name: "أنواع البكجات" }).getByRole("tab");
  await expect(tabs).toHaveCount(groups.length);
  expect(await tabs.evaluateAll((ts) => ts.map((t) => t.getAttribute("data-package-tab")))).toEqual(groups);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toHaveCount(1); // hidden panels are not exposed
  const visibleCards = () => page.locator("[data-package-panel]:not([hidden]) [data-package-card]");
  expect(await visibleCards().count()).toBeGreaterThan(0);

  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "false");
  await expect(page.locator(`[data-package-panel]:not([hidden]) [data-package-card="${PKG}"]`)).toBeVisible();

  // RTL: ArrowLeft moves to the next tab (reading order), ArrowRight back; Home/End jump; focus follows.
  await tabs.nth(1).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(2)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(tabs.nth(groups.length - 1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  // Only the selected tab is in the Tab order.
  expect(await tabs.evaluateAll((ts) => ts.filter((t) => t.getAttribute("tabindex") === "0").length)).toBe(1);
});

test("a link to /packages#<slug> opens the tab that holds the package and shows it; the card names its active offer", async ({ page }) => {
  await page.goto(`${BASE}/packages#${PKG}`);
  const card = page.locator(`[data-package-card="${PKG}"]`);
  await expect(card).toBeVisible();
  await expect(card).toBeInViewport();
  await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true"); // «${PKG}» is in the second group
  const offer = card.locator("[data-package-offer]");
  await expect(offer).toContainText("عليه عرض");
  await expect(offer).toContainText(A.title);
  await expect(offer).toHaveAttribute("href", `/offers/${A.slug}`);
  // Only the linked package carries it.
  await expect(page.locator("[data-package-offer]")).toHaveCount(1);
  // The offer page's link back to the package lands on the same card.
  await page.goto(`${BASE}/offers/${A.slug}`);
  await page.locator(`a[href="/packages#${PKG}"]`).first().click();
  await expect(page.locator(`[data-package-card="${PKG}"]`)).toBeVisible();
});

test("axe: /packages (tabs + offer bar) has no serious/critical violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${BASE}/packages`);
  await page.waitForTimeout(500);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.nodes.length})`)).toEqual([]);
});

test("@mobile offer bar and tabs fit from 360 px: no horizontal page scroll, targets at least 44 px", async ({ browser }) => {
  for (const width of [360, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await ctx.newPage();
    await skipSiteIntro(page);
    // Home: the strip (no bar there); its link is a full-size touch target.
    await page.goto(`${BASE}/`);
    await expect(page.locator("[data-offer-carousel]")).toBeVisible();
    expect(await overflowPx(page), `/@${width}`).toBe(0);
    const homeTargets = page.locator("[data-offer-carousel] a, [data-offer-carousel] button:visible");
    for (const box of await homeTargets.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ h: r.height, w: r.width })))) {
      expect(box.h).toBeGreaterThanOrEqual(44);
      expect(box.w).toBeGreaterThanOrEqual(44);
    }
    await page.goto(`${BASE}/packages`);
    await expect(bar(page)).toBeVisible();
    expect(await overflowPx(page), `/packages@${width}`).toBe(0);
    for (const box of await page.locator("[data-offer-bar] a, [role=tab]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(box).toBeGreaterThanOrEqual(44);
    }
    await ctx.close();
  }
});

test("home strip with one active offer: no buttons, progress or change; the offer stays put", async ({ page, browser }) => {
  expect((await db.from("offers").update({ ends_on: day(-1) }).eq("slug", B.slug)).error).toBeNull();
  try {
    await refreshPublicCache(browser);
    await skipSiteIntro(page);
    await page.goto(`${BASE}/`);
    const c = page.locator("[data-offer-carousel]");
    await expect(c.locator(`[data-offer-slide="${A.slug}"]`)).toBeVisible();
    await expect(c.getByRole("button")).toHaveCount(0);
    await expect(c.locator("[data-offer-progress]")).toHaveCount(0);
    await page.waitForTimeout(7_000);
    await expect(c.locator(`[data-offer-slide="${A.slug}"]`)).toBeVisible();
  } finally {
    await db.from("offers").update({ ends_on: B.ends_on }).eq("slug", B.slug);
    await refreshPublicCache(browser);
  }
});

test("home strip pauses on hover, on keyboard focus and in a hidden tab, and resumes with a full 3 s; reduced motion never changes it", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await skipSiteIntro(page);
  await page.goto(`${BASE}/`);
  const c = page.locator("[data-offer-carousel]");
  const current = async () => c.locator("[data-offer-slide]").last().getAttribute("data-offer-slide");
  await expect(c.locator(`[data-offer-slide="${A.slug}"]`)).toBeVisible();

  await c.hover();
  await expect(c).toHaveAttribute("data-paused", "1");
  const held = await current();
  await page.waitForTimeout(4_500);
  expect(await current()).toBe(held);
  await page.mouse.move(5, 5);
  await expect(c).toHaveAttribute("data-paused", "0");
  await page.waitForTimeout(1_500);
  expect(await current(), "no jump on resume: the current offer gets a full interval").toBe(held);
  await expect.poll(current, { timeout: 4_000 }).not.toBe(held);

  // Keyboard focus inside the strip.
  await c.locator("[data-offer-carousel-link]").last().focus();
  await expect(c).toHaveAttribute("data-paused", "1");
  const focused = await current();
  await page.waitForTimeout(4_500);
  expect(await current()).toBe(focused);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(c).toHaveAttribute("data-paused", "0");

  // A hidden tab.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(c).toHaveAttribute("data-paused", "1");
  const away = await current();
  await page.waitForTimeout(4_500);
  expect(await current()).toBe(away);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(c).toHaveAttribute("data-paused", "0");
  await page.close();

  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const still = await ctx.newPage();
  await skipSiteIntro(still);
  await still.goto(`${BASE}/`);
  const s2 = still.locator("[data-offer-carousel]");
  await expect(s2.locator(`[data-offer-slide="${A.slug}"]`)).toBeVisible();
  await expect(s2).toHaveAttribute("data-paused", "1");
  await still.waitForTimeout(7_000);
  await expect(s2.locator(`[data-offer-slide="${A.slug}"]`)).toBeVisible();
  await ctx.close();
});

test("when the offers end, the bar, the card's offer line and the header «العروض» link leave the site", async ({ page, browser }) => {
  expect((await db.from("offers").update({ ends_on: day(-1) }).like("slug", `${P}-%`)).error).toBeNull();
  await refreshPublicCache(browser);
  await skipSiteIntro(page);
  for (const path of ["/", "/packages"]) {
    await page.goto(`${BASE}${path}`);
    await expect(bar(page), path).toHaveCount(0);
    await expect(page.locator("[data-offer-carousel]"), path).toHaveCount(0);
  }
  await expect(page.locator("[data-package-offer]")).toHaveCount(0);
  expect((await fetch(new URL(`/offers/${A.slug}`, BASE), { redirect: "manual" })).status).toBe(404);
  // No active offer: the header link would lead to an empty page, so it is not shown (the saved menu row is never written).
  await page.goto(`${BASE}/`);
  await expect(headerOffers(page)).toHaveCount(0);
  await expect(page.locator("header nav[aria-label='القائمة الرئيسية'] a[href='/packages']").first()).toBeVisible();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const m = await ctx.newPage();
  await skipSiteIntro(m);
  await m.goto(`${BASE}/`);
  expect(await mobileMenuHrefs(m)).not.toContain("/offers");
  await ctx.close();
  // The page itself still answers (old links), with its empty state.
  expect((await fetch(new URL("/offers", BASE))).status).toBe(200);
});
