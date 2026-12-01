import { expect, test, type Browser } from "@playwright/test";
import { BASE, db, newLoggedIn, overflowPx, skipSiteIntro, publishHomeDraft } from "./qa-helpers";

// Hero counters (migrations 0036, 0042): starting numbers typed by the owner in «الواجهة» (they then grow with what is
// published — hero-counters.spec); empty = not shown; none = no row. The owner design shows photos and videos only.
const COLS = "hero_stat_videos, hero_stat_photos, hero_stat_events, hero_stat_photos_since, hero_stat_videos_since";
let before: Record<string, number | null>;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  before = (await db.from("business_settings").select(COLS).eq("id", 1).single()).data as Record<string, number | null>;
});
test.afterAll(async () => {
  await db.from("business_settings").update(before).eq("id", 1);
});

async function save(browser: Browser, v: { videos: string; photos: string }) {
  const page = await newLoggedIn(browser, "admin", "/admin/content/home");
  await page.goto(`${BASE}/admin/content/home`, { waitUntil: "networkidle" }); // hydrated before typing
  const form = page.getByTestId("home-form");
  await form.getByTestId("hero-stat-videos").fill(v.videos);
  await form.getByTestId("hero-stat-photos").fill(v.photos);
  await form.getByRole("button", { name: "حفظ التغييرات" }).click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  await publishHomeDraft(page);
  await page.context().close();
}
async function heroStats(browser: Browser, width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await skipSiteIntro(ctx);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`);
  const items = p.locator("[data-hero-stats] [data-hero-stat]");
  const out = { texts: await items.allInnerTexts(), overflow: await overflowPx(p), page: p, ctx };
  return out;
}
const clean = (t: string[]) => t.map((x) => x.replace(/\s+/g, " ").trim());

test("HS1: the owner's photo and video numbers show under the hero; a cleared one is hidden; none = no row", async ({ browser }) => {
  await db.from("business_settings").update({ hero_stat_events: 2436 }).eq("id", 1);
  await save(browser, { videos: "1250", photos: "48000" });
  expect((await db.from("business_settings").select("hero_stat_videos, hero_stat_photos, hero_stat_events").eq("id", 1).single()).data).toEqual({
    hero_stat_videos: 1250,
    hero_stat_photos: 48000,
    hero_stat_events: 2436, // not in the design: kept as saved (its admin field is disabled)
  });
  await expect
    .poll(async () => { const r = await heroStats(browser); await r.ctx.close(); return clean(r.texts); }, { timeout: 20_000 })
    .toEqual(["48,000+ صورة وثقناها", "1,250+ فيديو من مناسباتكم"]);
  for (const w of [1440, 390, 360]) {
    const r = await heroStats(browser, w);
    expect(r.overflow, `no horizontal scroll at ${w}`).toBe(0);
    await r.page.screenshot({ path: test.info().outputPath(`hero-stats-${w}.png`) });
    await r.ctx.close();
  }

  await save(browser, { videos: "1250", photos: "" });
  await expect.poll(async () => { const r = await heroStats(browser); await r.ctx.close(); return r.texts.length; }, { timeout: 20_000 }).toBe(1);

  await save(browser, { videos: "", photos: "" });
  await expect
    .poll(async () => { const r = await heroStats(browser); const n = await r.page.locator("[data-hero-stats]").count(); await r.ctx.close(); return n; }, { timeout: 20_000 })
    .toBe(0);
});

test("HS2: zero or a fraction is refused and nothing is stored", async ({ browser }) => {
  await db.from("business_settings").update({ hero_stat_videos: 7, hero_stat_photos: null }).eq("id", 1);
  const page = await newLoggedIn(browser, "admin", "/admin/content/home");
  await page.goto(`${BASE}/admin/content/home`, { waitUntil: "networkidle" });
  const form = page.getByTestId("home-form");
  // bypass the browser's own min/step check to reach the server rule
  await form.getByTestId("hero-stat-videos").evaluate((el: HTMLInputElement) => { el.removeAttribute("min"); el.removeAttribute("step"); });
  await form.getByTestId("hero-stat-videos").fill("0");
  await form.getByRole("button", { name: "حفظ التغييرات" }).click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "0");
  await expect(form.getByTestId("action-msg")).toContainText("عدد الفيديوهات");
  expect((await db.from("business_settings").select("hero_stat_videos").eq("id", 1).single()).data!.hero_stat_videos).toBe(7);
  await page.context().close();
});
