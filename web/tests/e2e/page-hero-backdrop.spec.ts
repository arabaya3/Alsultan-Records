import { expect, test } from "@playwright/test";
import { BASE, skipSiteIntro } from "./qa-helpers";

/**
 * Inner-page hero backdrop (PageHero): one fixed photo (the site hero photo, else the first album cover) on every inner page (owner request,
 * 2026-11-30). It no longer rotates through the album covers. Album pages keep no backdrop. Read-only; relies on
 * a seeded published album. Run: BASE_URL=http://localhost:3401 npx playwright test page-hero-backdrop
 */
const DISPLAY = /\/p\/[0-9a-f-]{36}\/display$/;

async function heroPhotos(page: import("@playwright/test").Page, path: string): Promise<string[]> {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>("main img, body > div img")]
      .filter((i) => /\/p\/[0-9a-f-]{36}\/display/.test(i.currentSrc || i.src) && i.closest(".hero-flow"))
      .map((i) => new URL(i.currentSrc || i.src).pathname),
  );
}

test("BD1: every inner page shows the same single hero photo; no album covers rotate in", async ({ page }) => {
  test.setTimeout(90_000);
  await skipSiteIntro(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  const seen = new Set<string>();
  for (const path of ["/privacy", "/offers", "/packages", "/about", "/work"]) {
    const photos = await heroPhotos(page, path);
    expect(photos, `${path}: one hero photo`).toHaveLength(1);
    seen.add(photos[0]);
    await expect(page.locator("[data-rotating-backdrop-area]"), `${path}: no rotation`).toHaveCount(0);
  }
  expect([...seen], "the same photo on every page").toHaveLength(1);

  // Wait past the old rotation interval (8 s): no other cover is requested.
  await page.goto(`${BASE}/privacy`, { waitUntil: "networkidle" });
  const later: string[] = [];
  page.on("request", (r) => {
    if (DISPLAY.test(r.url())) later.push(new URL(r.url()).pathname);
  });
  await page.waitForTimeout(18_000);
  expect(later.filter((p) => !seen.has(p)), "no other cover loaded").toEqual([]);
});
