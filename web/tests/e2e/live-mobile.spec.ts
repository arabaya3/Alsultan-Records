import { expect, test } from "@playwright/test";

/**
 * Mobile smoke test for the public site (runs in the `mobile` project: tests tagged @mobile).
 *   BASE_URL=https://sultan-records.vercel.app npx playwright test tests/e2e/live-mobile.spec.ts --project=mobile
 * Read-only: touches no data.
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3400";

test("home on a phone: WhatsApp booking, menu without portal, no player, no overflow @mobile", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await expect(page.locator("header img[src*='logo']").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Booking goes to the verified WhatsApp number with a prefilled Arabic message.
  const wa = page.locator('a[href^="https://wa.me/970598677477?text="]:visible').first();
  await expect(wa).toBeVisible();
  expect(decodeURIComponent((await wa.getAttribute("href"))!.split("text=")[1])).toMatch(/[؀-ۿ]/);

  // Menu: no client portal / tracking.
  await page.getByRole("button", { name: /القائمة|menu/i }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("بوابة العميل")).toHaveCount(0);
  await expect(dialog.locator('a[href^="/portal"], a[href^="/track"]')).toHaveCount(0);
  // «تسجيل الدخول» (owner request): exactly one plain /login entry in the menu — never a deep link into admin/portal.
  expect(await dialog.locator('a[href^="/login"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["/login"]);
  await page.keyboard.press("Escape");

  // The poster home page has no player: nothing to load, before or after a tap.
  expect(await page.locator("iframe, video").count()).toBe(0);

  // Footer: phone readable LTR, no overflow.
  const tel = page.locator('footer a[href^="tel:"]:visible').first(); // the desktop line hides its own copy on phones;
  await expect(tel).toBeVisible();
  expect(await tel.evaluate((e) => e.getAttribute("dir") === "ltr" || !!e.closest('[dir="ltr"]') || !!e.querySelector('[dir="ltr"]'))).toBe(true);
  await page.screenshot({ path: "../docs/screenshots/live/live-home-mobile.png", fullPage: true });
  expect(errors.filter((e) => !/youtube|ytimg|googlevideo|doubleclick/i.test(e))).toEqual([]);
});

test("works page on a phone opens every video @mobile", async ({ page }) => {
  await page.goto(`${BASE}/work?tab=videos`, { waitUntil: "networkidle" });
  const cards = page.locator("main button:has(img[src*='i.ytimg.com'])");
  const n = await cards.count();
  expect(n).toBeGreaterThanOrEqual(5);
  for (let i = 0; i < n; i++) {
    await cards.nth(i).scrollIntoViewIfNeeded();
    await cards.nth(i).click();
    await expect(page.locator('[role="dialog"] iframe')).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}/);
    await page.getByRole("button", { name: "إغلاق الفيديو" }).click();
    // The mobile menu dialog stays in the DOM (hidden); only the video dialog must be gone.
    await expect(page.locator('[role="dialog"]:has(iframe)')).toHaveCount(0);
  }
  await page.screenshot({ path: "../docs/screenshots/live/live-work-mobile.png", fullPage: true });
});
