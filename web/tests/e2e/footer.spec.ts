import { expect, test } from "@playwright/test";
import path from "node:path";

/**
 * Footer (redesign v2 «الكادر»): closing line, primary WhatsApp button, one links line on desktop, two columns on phones;
 * overflow, touch targets, screenshots.
 *   BASE_URL=http://localhost:3600 npx playwright test tests/e2e/footer.spec.ts --project=chromium
 */
const SHOTS = path.resolve(__dirname, "../../../docs/screenshots/before-after");
const WIDTHS = [360, 390, 768, 1440, 1920];

test.describe.configure({ mode: "serial" });

test("footer: no closing «فرحتك إلها حكاية.» block (owner, 2026-12-18), desktop links line", async ({ browser }) => {
  for (const width of [1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto("/", { waitUntil: "networkidle" });
    const f = page.locator("[data-site-footer]");
    await expect(f).not.toContainText("فرحتك إلها حكاية.");
    await expect(f.locator("a[data-whatsapp-cta]")).toHaveCount(0);
    const links = await f.locator("a:visible").evaluateAll((as) => as.map((a) => a.textContent?.trim()));
    for (const t of ["Facebook", "YouTube", "تواصل معنا", "الخصوصية", "الشروط"]) expect(links).toContain(t);
    await expect(f).toContainText("© جميع الحقوق محفوظة");
    const footer = await f.boundingBox();
    expect(footer!.width).toBe(width); // full-width background, content in the container
    await page.close();
  }
});

test("no horizontal overflow; footer links are >=44px tall on mobile", async ({ browser }) => {
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 1024 });
    for (const route of ["/", "/work", "/book", "/contact"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${route} @${width}`).toBeLessThanOrEqual(0);
    }
    if (width < 768) {
      const heights = await page
        .locator("[data-site-footer] a:visible")
        .evaluateAll((as) => as.map((a) => [a.textContent?.trim(), a.getBoundingClientRect().height] as const));
      for (const [label, h] of heights) expect(h, `touch target "${label}" @${width}`).toBeGreaterThanOrEqual(44);
      const footer = await page.locator("[data-site-footer]").boundingBox();
      test.info().annotations.push({ type: `footer@${width}`, description: `${footer?.height}px` });
    }
    await page.close();
  }
});

test("footer content: ltr phone, no duplicates on screen, no portal/track", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const f = page.locator("[data-site-footer]");
  // Desktop: the phone left with the closing block (owner, 2026-12-18); phones keep it in their contact grid, ltr.
  await expect(f.locator('a[href^="tel:"]:visible')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(f.locator('a[href^="tel:"]:visible')).toHaveAttribute("dir", "ltr");
  await expect(f.locator('a[href^="tel:"]:visible')).toHaveText("+970598677477");
  await page.setViewportSize({ width: 1440, height: 900 });
  const hrefs = await f.locator("a:visible").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(new Set(hrefs).size).toBe(hrefs.length);
  // Desktop: site pages are in the header nav; the footer line keeps contact and the legal links.
  for (const h of ["/contact", "/privacy", "/terms"]) expect(hrefs).toContain(h);
  for (const h of ["/work", "/services", "/about", "/packages", "/offers"]) expect(hrefs).not.toContain(h);
  const header = await page.locator("header nav[aria-label='القائمة الرئيسية'] a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const h of ["/work", "/packages", "/about"]) expect(header).toContain(h);
  expect(header).not.toContain("/services"); // the services page was removed
  expect(hrefs.some((h) => h?.startsWith("/portal") || h?.startsWith("/track"))).toBe(false);
});

test("after screenshots", async ({ browser }) => {
  for (const width of [1440, 390, 360, 768, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: width >= 1440 ? 900 : 844 } });
    await page.goto("/", { waitUntil: "networkidle" });
    // Scroll through so on-scroll reveals settle, then back to the top.
    const h = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < h; y += 500) {
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `after-home-${width}.png`), fullPage: true });
    if (width === 1440) await page.screenshot({ path: path.join(SHOTS, "after-home-1440-fold.png") });
    if (width === 1440 || width === 390) {
      await page.locator("[data-site-footer]").screenshot({ path: path.join(SHOTS, `after-footer-${width}.png`) });
    }
    await page.close();
  }
});
