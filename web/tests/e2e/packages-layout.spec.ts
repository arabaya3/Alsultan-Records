import { expect, test } from "@playwright/test";
import { BASE, overflowPx, skipSiteIntro } from "./qa-helpers";

// Packages page, redesign v2: dark head with underline tabs (gold line under the active one), stone content with the
// grooms' comparison or rows; no «0 شيكل», no horizontal scroll, Arabic text not clipped, every package keeps its own
// WhatsApp «استفسر عن هذا البكج».
for (const width of [1440, 768, 390, 360]) {
  test(`PL1 @${width}: v2 tabs and content, no overflow, nothing clipped`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 1000 } });
    await skipSiteIntro(ctx);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/packages`, { waitUntil: "networkidle" });
    expect(await overflowPx(page)).toBe(0);
    await expect(page.locator("main")).not.toContainText(/(^|\s)0 شيكل/);
    const panel = page.locator("[data-package-panel]:not([hidden])").first();
    const asks = panel.locator("a[data-whatsapp-cta]:visible");
    expect(await asks.count()).toBeGreaterThan(0);
    const clipped = await panel.evaluate((p) => [...p.querySelectorAll("*")].filter((e) => !e.closest(".sr-only") && e.scrollWidth > e.clientWidth + 1 && !/visible|auto|scroll/.test(getComputedStyle(e).overflowX)).length);
    expect(clipped).toBe(0);
    const tab = page.locator("[data-package-tabs] [aria-selected=true]");
    if (await tab.count()) {
      const line = tab.locator("span").last();
      await expect(line).toHaveCSS("background-color", "rgb(200, 164, 92)");
      expect(await line.evaluate((e) => getComputedStyle(e).transform)).toMatch(/matrix\(1, 0, 0, 1|none/);
    }
    await page.screenshot({ path: test.info().outputPath(`packages-${width}.png`), fullPage: true });
    await ctx.close();
  });
}
