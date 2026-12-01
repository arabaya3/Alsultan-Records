import { expect, test, type Page } from "@playwright/test";
import { BASE, db, newLoggedIn, skipSiteIntro, publishHomeDraft } from "./qa-helpers";

/**
 * «خلفية الصفحات» (migration 0044): the photo chosen in «الواجهة» is the fixed backdrop of every inner page's title
 * band; the home hero photo setting is untouched; removing the choice goes back to the automatic photo.
 * LOCAL STACK ONLY (writes business_settings through the admin form, restored afterwards).
 *   BASE_URL=http://localhost:3401 npx playwright test page-background --project=chromium
 */
test.describe.configure({ mode: "serial" });

const PAGES = ["/privacy", "/offers", "/about", "/work"];

async function heroPhoto(page: Page, path: string): Promise<string | null> {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  const srcs = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>(".hero-flow img")]
      .map((i) => new URL(i.currentSrc || i.src).pathname)
      .filter((p) => /^\/p\/[0-9a-f-]{36}\/display$/.test(p)),
  );
  expect(srcs.length, `${path}: at most one hero photo`).toBeLessThanOrEqual(1);
  return srcs[0] ? srcs[0].split("/")[2] : null;
}

async function saveHome(admin: Page) {
  const form = admin.getByTestId("home-form");
  await form.getByRole("button", { name: /حفظ/ }).click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  await publishHomeDraft(admin);
}

let before: { page_hero_photo_id: string | null; hero_cover_photo_id: string | null; hero_cover_source: string | null };

test.beforeAll(async () => {
  before = (await db.from("business_settings").select("page_hero_photo_id, hero_cover_photo_id, hero_cover_source").eq("id", 1).single()).data!;
});
test.afterAll(async () => {
  await db.from("business_settings").update({ page_hero_photo_id: before.page_hero_photo_id }).eq("id", 1);
});

test("PB1 a chosen «خلفية الصفحات» shows on every inner page; removing it restores the automatic photo", async ({ browser, page }) => {
  test.setTimeout(120_000);
  await skipSiteIntro(page);
  const auto = await heroPhoto(page, "/privacy");

  const admin = await newLoggedIn(browser, "owner", "/admin/content/home");
  const picker = admin.getByTestId("picker-page_hero_photo_id");
  const hidden = picker.locator('input[type="hidden"][name="page_hero_photo_id"]');
  const pick = async (which: "first" | "last") => {
    await picker.getByRole("button", { name: "اختيار صورة" }).click();
    const choices = picker.locator("li button");
    await (which === "first" ? choices.first() : choices.last()).click();
    return hidden.inputValue();
  };
  // A photo other than the automatic one, so the change is visible.
  let chosen = await pick("last");
  if (chosen === auto) chosen = await pick("first");
  expect(chosen).toMatch(/^[0-9a-f-]{36}$/);
  await saveHome(admin);

  const s = (await db.from("business_settings").select("page_hero_photo_id, hero_cover_photo_id, hero_cover_source").eq("id", 1).single()).data!;
  expect(s.page_hero_photo_id).toBe(chosen);
  // The home hero setting is untouched.
  expect({ hero_cover_photo_id: s.hero_cover_photo_id, hero_cover_source: s.hero_cover_source }).toEqual({ hero_cover_photo_id: before.hero_cover_photo_id, hero_cover_source: before.hero_cover_source });
  for (const path of PAGES) expect(await heroPhoto(page, path), path).toBe(chosen);

  // Remove the choice → automatic photo again.
  await admin.goto(`${BASE}/admin/content/home`);
  await admin.getByTestId("picker-page_hero_photo_id").getByRole("button", { name: "إزالة" }).click();
  await saveHome(admin);
  expect((await db.from("business_settings").select("page_hero_photo_id").eq("id", 1).single()).data!.page_hero_photo_id).toBeNull();
  expect(await heroPhoto(page, "/privacy")).toBe(auto);
  await admin.context().close();
});

test("PB2 album pages keep no title-band photo even with «خلفية الصفحات» set", async ({ browser, page }) => {
  const photo = (await db.from("album_photos").select("id").eq("is_published", true).eq("upload_status", "ready").limit(1).single()).data!.id;
  const admin = await newLoggedIn(browser, "owner", "/admin/content/home");
  // Through the form, so the public cache is expired like a real save.
  await admin.getByTestId("picker-page_hero_photo_id").getByRole("button", { name: "اختيار صورة" }).click();
  await admin.getByTestId("picker-page_hero_photo_id").locator("li button").first().click();
  await saveHome(admin);
  await admin.context().close();
  expect(photo).toBeTruthy();
  await skipSiteIntro(page);
  const album = (await db.from("photo_albums").select("slug").eq("is_published", true).limit(1).single()).data!.slug;
  expect(await heroPhoto(page, `/work/albums/${album}`)).toBeNull();
});
