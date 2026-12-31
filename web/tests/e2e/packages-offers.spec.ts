import { expect, test, type Browser, type Page } from "@playwright/test";
import { BASE, db, newLoggedIn, setHiddenSlug } from "./qa-helpers";

/**
 * Packages (permanent bundles): admin + page, WhatsApp text, desktop + mobile nav, permissions. (The offers half of
 * this spec went with the admin offers section on 2026-12-31.) Everything is created and deleted THROUGH THE ADMIN
 * (cache invalidated).
 *   BASE_URL=http://localhost:3600 npx playwright test packages-offers
 */
test.describe.configure({ mode: "serial", timeout: 240_000 });

const S = Date.now().toString(36);
const PKG = { title: `بكج اختبار ${S}`, slug: `e2e-pkg-${S}` };
const html = async (path: string) => (await fetch(`${BASE}${path}`)).text();
let pkgId = "";
let admin: Page;

async function adminPage(browser: Browser) {
  admin ??= await newLoggedIn(browser, "admin", "/admin/content/packages");
  return admin;
}

async function adminDelete(page: Page, path: string, label: string) {
  await page.goto(`${BASE}${path}`);
  await page.getByRole("button", { name: label }).click();
  await page.getByRole("dialog").getByRole("button", { name: "حذف" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith(path.split("/").pop()!));
}

test.afterAll(async () => {
  // Through the admin (cache invalidation); DB sweep only as a last resort for anything a failed step left.
  if (admin) {
    if (pkgId) await adminDelete(admin, `/admin/content/packages/${pkgId}`, "حذف البكج نهائياً").catch(() => {});
    await admin.context().close();
  }
  await db.from("packages").delete().eq("slug", PKG.slug);
});

test("K1: admin creates a package (services, price, featured) → /packages, WhatsApp names the package", async ({ browser }) => {
  const page = await adminPage(browser);
  await page.goto(`${BASE}/admin/content/packages/new`);
  const form = page.getByTestId("package-form");
  await form.locator('input[name="title"]').fill(PKG.title);
  await setHiddenSlug(page, PKG.slug);
  await form.locator('textarea[name="description"]').fill("وصف بكج الاختبار.");
  await form.locator('input[name="items"]').first().fill("تصوير فوتوغرافي");
  await form.getByRole("button", { name: "+ إضافة بند" }).click();
  await form.locator('input[name="items"]').nth(1).fill("فيلم العرس");
  await form.locator('input[name="price"]').fill("3000");
  await form.locator('input[name="show_price"]').check();
  await form.locator('input[name="featured"]').check();
  await form.getByRole("button", { name: "نشر" }).click();
  await page.waitForURL(/\/admin\/content\/packages\/[0-9a-f-]{36}/);
  pkgId = page.url().match(/packages\/([0-9a-f-]{36})/)![1];

  await expect.poll(async () => (await html("/packages")).includes(PKG.title), { timeout: 15_000 }).toBe(true);
  const pub = await browser.newPage();
  // A package without a group sits in the «بكجات أخرى» tab: its own link (/packages#<slug>) opens that tab.
  await pub.goto(`${BASE}/packages#${PKG.slug}`);
  const card = pub.locator(`[data-package-card="${PKG.slug}"]`);
  await expect(card).toBeVisible();
  await expect(pub.getByRole("tab", { selected: true })).toHaveAttribute("data-package-tab", "بكجات أخرى");
  await expect(card.locator("[data-package-items] li")).toHaveText(["تصوير فوتوغرافي", "فيلم العرس"]);
  await expect(card.locator("[data-package-price]")).toBeVisible();
  await expect(card.locator("[data-package-featured]")).toHaveText("مميّز");
  const wa = await card.locator('a[href^="https://wa.me/"]').getAttribute("href");
  expect(decodeURIComponent(new URL(wa!).searchParams.get("text")!)).toBe(`مرحباً، بدي أستفسر عن بكج: ${PKG.title}`);
  await pub.close();
});

// K2/K3 (offer order, offer→package link, expiry) were removed with the admin offers section (2026-12-31;
// packages replace it).

test("K4: hiding the package removes it from /packages", async ({ browser }) => {
  const page = await adminPage(browser);
  await page.goto(`${BASE}/admin/content/packages`);
  // publish/hide is a visible button on the row (admin redesign)
  const pkgRow = page.getByTestId("sort-row").filter({ has: page.getByTestId("package-row").filter({ hasText: PKG.title }) });
  await pkgRow.getByTestId("package-row-publish").getByRole("button", { name: "إخفاء", exact: true }).click();
  await expect.poll(async () => (await db.from("packages").select("status").eq("id", pkgId).single()).data?.status).toBe("hidden");
  await expect.poll(async () => (await html("/packages")).includes(PKG.title), { timeout: 15_000 }).toBe(false);
});

test("K5: desktop + mobile nav: أعمالنا | البكجات | العروض | من نحن, each with its own page (no «الخدمات» link)", async ({ browser }) => {
  const want = [
    ["أعمالنا", "/work"],
    ["البكجات", "/packages"],
    ["العروض", "/offers"],
    ["من نحن", "/about"],
  ];
  const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desk.goto(`${BASE}/`);
  const items = await desk
    .locator("header nav[aria-label='القائمة الرئيسية']")
    .first()
    .locator("a")
    .evaluateAll((as) => as.map((a) => [a.textContent?.trim(), a.getAttribute("href")]));
  expect(items).toEqual(want);
  await desk.close();

  const mob = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mob.goto(`${BASE}/`);
  await mob.getByRole("button", { name: "فتح القائمة" }).click();
  const dialog = mob.getByRole("dialog", { name: "القائمة" });
  const mItems = await dialog.locator("a[href^='/']").evaluateAll((as) => as.map((a) => [a.textContent?.trim(), a.getAttribute("href")]));
  for (const w of want) expect(mItems).toContainEqual(w);
  expect(mItems.findIndex((x) => x[1] === "/packages")).toBeLessThan(mItems.findIndex((x) => x[1] === "/offers"));
  await dialog.getByRole("link", { name: "البكجات" }).click();
  await expect(mob).toHaveURL(/\/packages$/);
  await expect(mob.getByRole("heading", { level: 1 })).toContainText("البكجات");
  await mob.close();
  for (const p of ["/packages", "/offers"]) expect((await fetch(`${BASE}${p}`)).status).toBe(200);
});

for (const who of ["staff", "a"] as const) {
  test(`K6: ${who} cannot open the packages admin`, async ({ browser }) => {
    const page = await newLoggedIn(browser, who, who === "staff" ? "/admin/content/packages" : "/portal");
    if (who !== "staff") await page.goto(`${BASE}/admin/content/packages/new`);
    await expect(page.getByTestId("forbidden")).toBeVisible();
    expect(await page.getByTestId("package-form").count()).toBe(0);
    await page.context().close();
  });
}
