import { devices, expect, test } from "@playwright/test";

/**
 * Album photo viewer on phones: Back closes the viewer and stays on the album (owner request 2026-12-01); closing it
 * with «إغلاق» or Esc leaves no extra history entry, so the next Back leaves the album.
 * LOCAL STACK + PRODUCTION BUILD: BASE_URL=http://localhost:3401 npx playwright test tests/e2e/lightbox-back.spec.ts --project=chromium
 */
const { defaultBrowserType: _ignored, ...iphone } = devices["iPhone 13"];
void _ignored;
test.use(iphone);

const viewer = "[role=dialog][aria-label^='صور']";

test("Back closes the album viewer, keeps the scroll; «إغلاق»/Esc leave no extra history entry", async ({ page }) => {
  await page.goto("/");
  const album = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>("a[href*='/albums/']")].map((a) => a.getAttribute("href") ?? "").find((h) => h.split("/").length > 3),
  );
  expect(album, "a published album linked from the home page").toBeTruthy();
  await page.locator(`a[href="${album}"]:visible`).first().click();
  await page.waitForURL(`**${album}`);
  const thumb = page.locator("main button[aria-label^='عرض الصورة']").nth(2);
  await thumb.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => Math.round(scrollY));

  await thumb.click();
  await expect(page.locator(viewer)).toBeVisible();
  await page.goBack();
  await expect(page.locator(viewer)).toHaveCount(0);
  expect(decodeURI(page.url())).toContain(decodeURI(album!));
  expect(await page.evaluate(() => Math.round(scrollY))).toBe(y);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");

  await thumb.click();
  await page.locator(viewer).getByRole("button", { name: "إغلاق" }).click();
  await expect(page.locator(viewer)).toHaveCount(0);
  await thumb.click();
  await page.keyboard.press("Escape");
  await expect(page.locator(viewer)).toHaveCount(0);
  expect(decodeURI(page.url())).toContain(decodeURI(album!));

  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
});
