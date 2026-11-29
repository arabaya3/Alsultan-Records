import path from "node:path";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { BASE, SHOTS, db, overflowPx, refreshPublicCache, skipSiteIntro } from "./qa-helpers";

/**
 * Home cinematic banner (owner design 2026-11-29): hero, counters, «من نحن» and the offer strip are one banner, and the
 * albums start right under it. LOCAL STACK ONLY: shows «من نحن» and the albums (limit 4) through the secret key and
 * restores the sections afterwards.
 *   BASE_URL=http://localhost:4100 npx playwright test home-editorial --project=chromium
 */
test.describe.configure({ mode: "serial", timeout: 300_000 });

type Row = { key: string; is_visible: boolean; sort_order: number; item_limit: number };
let before: Row[] = [];
// Two active offers for the strip (local fixtures; the first carries the live offer's real name, so the screenshots read true).
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron" }).format(new Date());
const OFFERS = [
  { slug: "e2e-banner-a", title: "الباقة الفضية", status: "published", currency: "ILS", starts_on: today, ends_on: null, pinned_home: true, sort_order: 1 },
  { slug: "e2e-banner-b", title: "عرض الشريط الثاني", status: "published", currency: "ILS", starts_on: today, ends_on: null, pinned_home: false, sort_order: 2 },
];

async function showOnly(order: Record<string, number>) {
  for (const r of before) {
    const n = order[r.key];
    await db.from("site_sections").update({ is_visible: !!n, ...(n ? { sort_order: n } : {}) }).eq("key", r.key);
  }
}

test.beforeAll(async ({ browser }) => {
  before = ((await db.from("site_sections").select("key, is_visible, sort_order, item_limit")).data ?? []) as Row[];
  await showOnly({ about: 1, albums: 2 });
  await db.from("site_sections").update({ item_limit: 4 }).eq("key", "albums");
  await db.from("offers").delete().like("slug", "e2e-banner-%");
  expect((await db.from("offers").insert(OFFERS)).error).toBeNull();
  await refreshPublicCache(browser);
});
test.afterAll(async ({ browser }) => {
  await db.from("offers").delete().like("slug", "e2e-banner-%");
  for (const r of before) await db.from("site_sections").update({ is_visible: r.is_visible, sort_order: r.sort_order, item_limit: r.item_limit }).eq("key", r.key);
  await refreshPublicCache(browser);
});

test("ED1: one banner — title, counters, «من نحن» and the offer strip in reading order, photo left, text right", async ({ page }) => {
  await skipSiteIntro(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`);
  const banner = page.locator("[data-home-hero]");
  await expect(banner).toHaveAttribute("data-banner", "merged");
  const about = banner.locator("[data-home-section=about]"); // inside the banner, not a second band
  await expect(page.locator("[data-home-section=about]")).toHaveCount(1);
  await expect(about.getByRole("heading", { level: 2 })).toHaveText("نحفظ الحكاية، لا المشهد فقط.");
  await expect(page.locator("#about-title")).toHaveText("من نحن"); // the admin title stays visible
  await expect(about.locator("[data-about-services] h3")).toHaveText(["تصوير فوتوغرافي", "تصوير فيديو"]);
  await expect(about).toContainText("طاقم نسائي منفصل");

  const y = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y;
  const h1 = await y("#hero-title");
  const stats = await y("[data-hero-stats]");
  const aboutY = await y("[data-home-section=about] h2");
  expect(h1).toBeLessThan(stats);
  expect(stats).toBeLessThan(aboutY);
  await expect(banner.locator("[data-hero-stat-value]")).toHaveText([/^[\d,]+\+$/, /^[\d,]+\+$/]); // photos then videos, English digits
  const strip = banner.locator("[data-offer-carousel]");
  await expect(strip).toBeVisible();
  {
    expect(aboutY).toBeLessThan((await strip.boundingBox())!.y);
    // Every 3 s the next real offer (same height, no jump).
    const h = (await strip.boundingBox())!.height;
    await expect(strip.locator("[data-offer-slide]")).toHaveAttribute("data-offer-slide", "e2e-banner-a");
    await page.mouse.move(5, 5);
    await expect(strip.locator("[data-offer-slide]")).toHaveAttribute("data-offer-slide", "e2e-banner-b", { timeout: 6000 });
    expect(Math.abs((await strip.boundingBox())!.height - h)).toBeLessThan(1);
    await expect(strip.locator("button")).toHaveCount(0); // no arrows or dots
    await expect(strip.locator("[data-offer-carousel-link]")).toHaveText("عرض التفاصيل");
  }

  const photo = (await banner.locator("[data-home-hero-photo]").boundingBox())!;
  const text = (await banner.locator("[data-hero-text]").boundingBox())!;
  expect(photo.x).toBe(0); // left
  expect(text.x).toBeGreaterThan(photo.x + photo.width * 0.85); // text on the right
  // The studio's brand photo rises from the photo column's lower edge (static file, not customer media).
  const brand = banner.locator("[data-about-photo] img");
  await expect(brand).toHaveAttribute("src", "/brand/about-photographer.webp");

  await about.locator("[data-about-work]").click();
  await expect(page).toHaveURL(/\/work$/);
});

test("ED2: the albums start right under the banner on the light band — four real albums with their own titles and counts", async ({ page }) => {
  await skipSiteIntro(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`);
  const next = await page.locator("[data-home-hero] + section").getAttribute("data-home-section");
  expect(next).toBe("albums");
  const band = page.locator("[data-home-section=albums]");
  await expect(band).toHaveAttribute("data-tone", "ivory");
  const cards = band.locator("[data-album-card]");
  await expect(cards).toHaveCount(4);
  const ys = await cards.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(new Set(ys).size).toBe(1);
  for (const slug of await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-album-card")!))) {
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

test("ED3: desktop, tablet and phone — no sideways scroll, axe clean, phone stacks photo → text with the button reachable; screenshots", async ({ page }) => {
  await skipSiteIntro(page);
  for (const w of [1440, 768, 390, 360]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`${BASE}/`);
    await page.waitForLoadState("networkidle");
    expect(await overflowPx(page), `@${w}`).toBe(0);
    const res = await new AxeBuilder({ page }).include("[data-home-hero]").include("[data-home-section=albums]").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `axe@${w}`).toEqual([]);
    if (w < 1024) {
      const photo = (await page.locator("[data-home-hero-photo]").boundingBox())!;
      const h1 = (await page.locator("#hero-title").boundingBox())!;
      expect(photo.y).toBeLessThan(h1.y);
      const cta = page.locator("[data-hero-text] a").first();
      await expect(cta).toBeVisible();
      expect((await cta.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (w !== 360) {
      // Reduced motion keeps the slideshow and the strip still, so the screenshot is steady.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.screenshot({ path: path.join(SHOTS, `home-banner-${w}.png`), fullPage: true, clip: { x: 0, y: 0, width: w, height: Math.min(await page.evaluate(() => (document.querySelector("[data-home-section=albums]") as HTMLElement).getBoundingClientRect().top + 420), 2600) } });
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
  }
});

test("ED4: «من نحن» hidden in the admin → the banner is the hero and counters only (no empty block)", async ({ page, browser }) => {
  await showOnly({ albums: 1 });
  await refreshPublicCache(browser);
  await skipSiteIntro(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`);
  await expect(page.locator("[data-home-hero]")).toHaveAttribute("data-banner", "hero");
  await expect(page.locator("[data-home-section=about]")).toHaveCount(0);
  await expect(page.locator("[data-hero-stats]")).toBeVisible();
  expect(await overflowPx(page)).toBe(0);
  await showOnly({ about: 1, albums: 2 });
  await refreshPublicCache(browser);
});
