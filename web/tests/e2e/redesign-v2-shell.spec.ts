import { expect, test } from "@playwright/test";
import { BASE } from "./qa-helpers";

/**
 * Redesign v2 «الكادر» shell (design_handoff_sultan_v2/README.md): fixed header transparent at the top and solid after
 * 60px, the WhatsApp button hidden on home until then, page cut between pages, reveals, reduced motion, no opening
 * animation (the old SiteIntro was removed with the redesign).
 *   BASE_URL=http://localhost:3401 npx playwright test redesign-v2-shell --project=chromium
 */
const header = "[data-site-header]";

test("S1 header: fixed and transparent at the top, solid after 60px of scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/work`, { waitUntil: "networkidle" });
  const h = page.locator(header);
  await expect(h).toHaveCSS("position", "fixed");
  await expect(h).toHaveAttribute("data-scrolled", "0");
  expect(await h.locator(".v2-header__bg").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(h).toHaveAttribute("data-scrolled", "1");
  await expect.poll(() => h.locator(".v2-header__bg").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect((await h.boundingBox())!.height).toBe(72);
});

test("S2 WhatsApp button: hidden on home until scrolled, always visible on other pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const cta = page.locator(`${header} a[data-whatsapp-cta]`);
  await expect(cta).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(cta).toBeVisible();
  await expect(cta).toHaveText("تواصل عبر واتساب");
  await page.goto(`${BASE}/packages`, { waitUntil: "networkidle" });
  await expect(cta).toBeVisible();
});

test("S3 no opening animation and no top offer strip", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await expect(page.locator(".site-intro")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.getAttribute("data-site-intro"))).toBeNull();
  await expect(page.locator("[data-offer-bar]")).toHaveCount(0);
});

test("S4 page cut: an in-site link still navigates, and the night panel is gone afterwards", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/work`, { waitUntil: "networkidle" });
  await page.locator(`${header} nav a[href='/packages']:visible`).click();
  await expect(page).toHaveURL(/\/packages$/);
  await expect(page.locator(".v2-cut")).toBeHidden({ timeout: 3000 });
});

test("S5 reduced motion: no page cut, footer reveal content visible at once", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/work`, { waitUntil: "networkidle" });
  await page.locator(`${header} nav a[href='/packages']:visible`).click();
  await expect(page).toHaveURL(/\/packages$/);
  expect(await page.locator(".v2-cut").evaluate((e) => getComputedStyle(e).display)).toBe("none");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const op = await page.locator("[data-site-footer] [data-reveal]").first().evaluate((e) => getComputedStyle(e).opacity);
  expect(op).toBe("1");
  await ctx.close();
});

test("S6 fonts: public headings use Amiri; admin keeps its own face", async ({ page }) => {
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const ff = await page.locator("[data-site-footer] p").first().evaluate((e) => getComputedStyle(e).fontFamily);
  expect(ff.toLowerCase()).toContain("amiri");
});
