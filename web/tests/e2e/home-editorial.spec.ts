import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { BASE, db, overflowPx, refreshPublicCache, skipSiteIntro } from "./qa-helpers";

/**
 * Home «من نحن» editorial band and the albums row (owner design 2026-11-29). LOCAL STACK ONLY: shows the albums section
 * (limit 4) through the secret key and restores the sections afterwards.
 *   BASE_URL=http://localhost:4100 npx playwright test home-editorial --project=chromium
 */
test.describe.configure({ mode: "serial", timeout: 300_000 });

type Row = { key: string; is_visible: boolean; sort_order: number; item_limit: number };
let before: Row[] = [];

test.beforeAll(async ({ browser }) => {
  before = ((await db.from("site_sections").select("key, is_visible, sort_order, item_limit")).data ?? []) as Row[];
  for (const r of before) {
    const order = { about: 1, albums: 2 }[r.key as "about" | "albums"];
    await db.from("site_sections").update({ is_visible: !!order, ...(order ? { sort_order: order } : {}) }).eq("key", r.key);
  }
  await db.from("site_sections").update({ item_limit: 4 }).eq("key", "albums");
  await refreshPublicCache(browser);
});
test.afterAll(async ({ browser }) => {
  for (const r of before) await db.from("site_sections").update({ is_visible: r.is_visible, sort_order: r.sort_order, item_limit: r.item_limit }).eq("key", r.key);
  await refreshPublicCache(browser);
});

test("ED1: «من نحن» — a published studio photo on the left, the owner's line, both services, the teams and a working «شاهد أعمالنا»", async ({ page }) => {
  await skipSiteIntro(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`);
  const about = page.locator("[data-home-section=about]");
  await expect(about.getByRole("heading", { level: 2 })).toHaveText("نحفظ الحكاية،لا المشهد فقط.");
  const img = about.locator("[data-about-photo] img");
  await expect(img).toHaveAttribute("src", /^\/p\/[0-9a-f-]{36}\/display$/); // only through the gated route
  const id = /\/p\/([0-9a-f-]{36})\//.exec((await img.getAttribute("src"))!)![1];
  const row = (await db.from("album_photos").select("is_published, deleted_at").eq("id", id).single()).data!;
  expect(row.is_published).toBe(true);
  expect(row.deleted_at).toBeNull();
  const photo = (await about.locator("[data-about-photo]").boundingBox())!;
  const head = (await about.getByRole("heading", { level: 2 }).boundingBox())!;
  expect(photo.x).toBe(0); // left
  expect(head.x).toBeGreaterThan(photo.x + photo.width * 0.9); // text on the right
  await expect(about.locator("[data-about-services] h3")).toHaveText(["تصوير فوتوغرافي", "تصوير فيديو"]);
  await expect(about).toContainText("طاقم نسائي منفصل");
  await about.locator("[data-about-work]").click();
  await expect(page).toHaveURL(/\/work$/);
});

test("ED2: albums — four real published albums with their own titles and photo counts, «كل الألبومات» works", async ({ page }) => {
  await skipSiteIntro(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`);
  const cards = page.locator("[data-home-section=albums] [data-album-card]");
  await expect(cards).toHaveCount(4);
  const ys = await cards.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(new Set(ys).size).toBe(1); // one balanced row on desktop
  const slugs = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-album-card")!));
  for (const slug of slugs) {
    const a = (await db.from("photo_albums").select("id, title, is_published").eq("slug", slug).single()).data!;
    expect(a.is_published).toBe(true);
    const n = (await db.from("album_photos").select("id", { count: "exact", head: true }).eq("album_id", a.id).eq("is_published", true).eq("upload_status", "ready").is("deleted_at", null)).count!;
    const card = page.locator(`[data-album-card="${slug}"]`);
    await expect(card).toContainText(a.title);
    const shown = (await card.locator("[data-album-count]").innerText()).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    expect(shown, slug).toContain(String(n));
    await expect(card.locator("img")).toHaveAttribute("src", /^\/p\/[0-9a-f-]{36}\/display$/);
  }
  await page.locator("[data-home-all-albums]").click();
  await expect(page).toHaveURL(/\/work\?tab=photos|\/work\/albums|\/albums/);
});

test("ED3: colour flows navy → warm → navy (no hard band edges), readable, no sideways scroll; phone too", async ({ page }) => {
  await skipSiteIntro(page);
  for (const w of [1440, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`${BASE}/`);
    const bg = await page.locator("[data-home-section=about]").evaluate((e) => getComputedStyle(e).backgroundImage);
    expect(bg).toContain("linear-gradient");
    expect(bg).toContain("rgb(14, 19, 34)"); // starts and ends in the page's navy
    expect(await overflowPx(page), `@${w}`).toBe(0);
    const res = await new AxeBuilder({ page }).include("[data-home-section=about]").include("[data-home-section=albums]").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `axe@${w}`).toEqual([]);
  }
});
