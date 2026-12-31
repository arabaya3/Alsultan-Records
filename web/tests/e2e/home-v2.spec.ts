import { expect, test } from "@playwright/test";
import { BASE, db, refreshPublicCache } from "./qa-helpers";

/**
 * Home, redesign v2 «الكادر» (design_handoff_sultan_v2): hero with the three newest album covers, «من نحن», works
 * (three videos + four albums), the current offer and the package groups; Latin digits, no emoji in names.
 *   BASE_URL=http://localhost:3401 npx playwright test home-v2 --project=chromium
 */
test.describe.configure({ mode: "serial", timeout: 180_000 });

const day = (offset: number) => {
  const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const d = new Date(`${t}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const OFFER = { slug: "e2e-home-v2-offer", title: "💎 عرض الرئيسية الجديدة", status: "published", currency: "ILS", starts_on: day(-1), ends_on: day(10), pinned_home: true, sort_order: 0, description: "1. البند الأول\n2. البند الثاني\n3. البند الثالث\n4. البند الرابع\n5. البند الخامس" };

test.beforeAll(async ({ browser }) => {
  await db.from("offers").delete().eq("slug", OFFER.slug);
  expect((await db.from("offers").insert(OFFER)).error).toBeNull();
  await refreshPublicCache(browser);
});
test.afterAll(async ({ browser }) => {
  await db.from("offers").delete().eq("slug", OFFER.slug);
  await refreshPublicCache(browser);
});

test("H1 hero: the design's title, «احجز مناسبتك» + «شاهد الأعمال» (no WhatsApp button), three frames (saved hero photo in the centre, then newest covers)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const hero = page.locator("[data-home-hero]");
  await expect(page.locator("#hero-title")).toContainText("وراء كل مناسبة حكاية تستحق أن تُروى");
  await expect(hero.getByRole("link", { name: "شاهد الأعمال" }).first()).toHaveAttribute("href", "/work");
  await expect(hero.locator("a[data-whatsapp-cta]")).toHaveCount(0);
  await expect(hero.locator("a[data-home-book]:visible")).toHaveCount(1);
  await expect(hero.locator("a[data-home-book]:visible")).toHaveAttribute("href", "/book");
  const newest = (await db.from("photo_albums").select("slug, published_at").eq("is_published", true).is("deleted_at", null).order("published_at", { ascending: false }).limit(10)).data!.map((a) => a.slug);
  const frames = await hero.locator("[data-hero-frames] a[href^='/work/albums/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("/").pop()!));
  expect(frames.length).toBeGreaterThanOrEqual(2);
  await expect(hero.locator("[data-hero-frames] [data-home-hero-photo] img[data-hero-photo=sharp]")).toHaveCount(1);
  for (const f of frames) expect(newest.slice(0, 5)).toContain(f);
  await expect(hero).toContainText("مرّر لتكمل الحكاية");
});

test("H2 «من نحن»: design copy, crew lines, Latin counters, illustrative image with empty alt, link to /about", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const about = page.locator("[data-home-section=about]");
  await expect(about.locator("#about-title")).toContainText("نحفظ الحكاية،");
  await expect(about).toContainText("طاقم نسائي مختص بالتصوير لحفلات النساء");
  await expect(about).toContainText("طاقم شباب مختص");
  await expect(about.locator("img[src*='about-studio']").first()).toHaveAttribute("alt", "");
  await expect(about.getByRole("link", { name: /تعرّف على الاستوديو/ })).toHaveAttribute("href", "/about");
  for (const t of await about.locator("[data-hero-stat]").allTextContents()) expect(t).not.toMatch(/[٠-٩]/);
});

test("H3 works: up to three videos (the first large) linking to their pages; four newest albums with Latin counts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const works = page.locator("[data-home-section=works]");
  const vids = works.locator("[data-home-work]");
  const n = await vids.count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(3);
  if (n === 3) expect(await vids.first().locator("xpath=..").getAttribute("class")).toContain("col-span-2");
  const albums = works.locator("[data-album-card]");
  expect(await albums.count()).toBeLessThanOrEqual(4);
  for (const t of await albums.allTextContents()) expect(t).not.toMatch(/[٠-٩]/);
  // Desktop: no section-wide head or «كل الأعمال» (owner, 2026-12-19); albums and videos each link to their tab.
  await expect(works.getByRole("link", { name: /كل الأعمال/ })).toBeHidden();
  await expect(works.getByRole("link", { name: /كل الفيديوهات/ })).toHaveAttribute("href", "/work?tab=videos");
  await expect(works.getByRole("link", { name: /كل الألبومات/ })).toHaveAttribute("href", "/work?tab=photos");
});

test("H4 offer + packages: the first active offer as one row (no emoji, 4 items + the rest counted), package groups link to /packages#slug", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const sec = page.locator("[data-home-section=offers]");
  await expect(sec).toContainText("عرض جارٍ الآن · لفترة محدودة");
  const row = sec.locator("[data-home-offer]");
  await expect(row).toHaveAttribute("href", `/offers/${OFFER.slug}`);
  await expect(row).toContainText("عرض الرئيسية الجديدة");
  await expect(row).not.toContainText("💎");
  await expect(row).toContainText("البند الرابع");
  await expect(row).not.toContainText("البند الخامس");
  await expect(row).toContainText("+ 1 بنود أخرى في التفاصيل");
  const tiles = await sec.locator("ul a[href^='/packages#']").count();
  expect(tiles).toBeGreaterThan(0);
});

test("H5 phone: two hero frames, full-width buttons, offer card, no horizontal scroll at 360 and 390", async ({ browser }) => {
  for (const width of [360, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.locator("[data-home-hero] [data-hero-frames-phone] a")).toHaveCount(2);
    await expect(page.locator("[data-home-section=offers]").getByRole("link", { name: /عرض التفاصيل/ }).last()).toBeVisible();
    await expect(page.getByRole("link", { name: "شاهد البكجات" })).toBeVisible();
    await page.close();
  }
});

test("H6 reduced motion: hero title and frames visible at once, no drift", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  expect(await page.locator("#hero-title").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(300);
  const tr = await page.locator("[data-drift]").first().evaluate((e) => (e as HTMLElement).style.translate);
  expect(tr).toBe("");
  await ctx.close();
});
