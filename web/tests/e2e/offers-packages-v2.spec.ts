import { expect, test } from "@playwright/test";
import { BASE, db, refreshPublicCache } from "./qa-helpers";

/**
 * Packages, offers and offer detail — redesign v2 «الكادر» (design_handoff_sultan_v2). Seeded packages (four groups,
 * «العرسان» first) + one temporary offer written here and removed afterwards.
 *   BASE_URL=http://localhost:3401 npx playwright test offers-packages-v2 --project=chromium
 */
test.describe.configure({ mode: "serial", timeout: 180_000 });
const SHOTS = "C:/tmp/users-shots";
const day = (offset: number) => {
  const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const d = new Date(`${t}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const DESC = [
  "1. تصوير حنّة العروسين",
  "- كاميرا صور احترافية.",
  "- كاميرا فيديو رونين.",
  "2. تصوير سهرة العريس",
  "- كاميرا صور لتوثيق النقوط.",
  "3. تصوير حمّام وزينة العريس",
  "- كاميرا صور.",
  "4. تصوير صالون العروس",
  "- جلسة تصوير خاصة للعروسين.",
  "5. تصوير قاعة الرجال",
  "- كاميرا فيديو.",
  "التسليمات والهدايا",
  "- 4 فلاشات.",
  "- ألبوم صور فخم.",
].join("\n");
const OFFER = { slug: "e2e-v2-offer", title: "💎 الباقة الاختبارية", status: "published", currency: "ILS", starts_on: day(-2), ends_on: day(30), pinned_home: true, sort_order: 0, description: DESC, terms: "لا يُجمع مع عروض أخرى." };

test.beforeAll(async ({ browser }) => {
  const pkg = (await db.from("packages").select("id").eq("status", "published").like("group_label", "%عرسان%").limit(1).single()).data;
  await db.from("offers").delete().eq("slug", OFFER.slug);
  expect((await db.from("offers").insert({ ...OFFER, package_id: pkg?.id ?? null })).error).toBeNull();
  await refreshPublicCache(browser);
});
test.afterAll(async ({ browser }) => {
  await db.from("offers").delete().eq("slug", OFFER.slug);
  await refreshPublicCache(browser);
});

test("P1 packages: head, group tabs with counts, «العرسان» comparison (✓/—), other groups as rows, «استفسر» links", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/packages`, { waitUntil: "networkidle" });
  await expect(page.locator("h1")).toContainText("بكج يناسب مناسبتك.");
  const tabs = page.locator("[data-package-tab]");
  expect(await tabs.count()).toBeGreaterThan(1);
  const compare = page.locator("[data-package-compare]:visible");
  await expect(compare).toHaveCount(1);
  expect(await compare.locator("text=✓").count()).toBeGreaterThan(0);
  await expect(compare.locator("a[data-whatsapp-cta]").first()).toHaveText("استفسر عن هذا البكج ←");
  await expect(compare.locator("[data-package-offer]")).toContainText("الباقة الاختبارية");
  await expect(compare.locator("[data-package-offer]")).not.toContainText("💎");
  await tabs.nth(1).click();
  await expect(page.locator("[data-package-rows]:visible")).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/v2-packages-1440.png`, fullPage: true });
});

test("P2 packages phone: the comparison is a segmented selector showing one package", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/packages`, { waitUntil: "networkidle" });
  const m = page.locator("[data-package-compare-mobile]");
  await expect(m).toBeVisible();
  const segs = m.getByRole("tab");
  expect(await segs.count()).toBeGreaterThan(1);
  const first = await m.locator("[data-package-card-mobile]").getAttribute("data-package-card-mobile");
  await segs.nth(1).click();
  await expect(m.locator("[data-package-card-mobile]")).not.toHaveAttribute("data-package-card-mobile", first!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS}/v2-packages-390.png`, fullPage: true });
});

test("O1 offers list: «العروض المتاحة», rows with status, name without emoji, price slot, 4 items + rest", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/offers`, { waitUntil: "networkidle" });
  await expect(page.locator("h1")).toContainText("عروض السلطان.");
  const row = page.locator(`[data-offer-card="${OFFER.slug}"]`);
  await expect(row).toContainText("عرض مميز · جارٍ الآن");
  await expect(row).toContainText("الباقة الاختبارية");
  await expect(row).not.toContainText("💎");
  await expect(row.locator("[data-offer-price]")).toHaveText("السعر عند الاستفسار");
  await expect(row.locator("[data-offer-preview] li")).toHaveCount(4);
  await expect(row.locator("[data-offer-more]")).toHaveText(/^\+ \d+ بنود أخرى في التفاصيل$/);
  await page.screenshot({ path: `${SHOTS}/v2-offers-1440.png`, fullPage: true });
});

test("O2 offer detail: back link, status, H1, numbered parts, gifts panel, sticky summary + one WhatsApp button; phone bar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/offers/${OFFER.slug}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "→ العروض" })).toHaveAttribute("href", "/offers");
  await expect(page.locator("h1")).toHaveText("الباقة الاختبارية");
  await expect(page.locator("[data-offer-section]")).toHaveCount(6);
  await expect(page.locator("[data-offer-section][data-accent='1']")).toContainText("التسليمات والهدايا");
  await expect(page.locator("[data-offer-dates]")).toContainText("حتى");
  await expect(page.locator("[data-offer-terms]")).toContainText("لا يُجمع مع عروض أخرى.");
  await expect(page.locator("main a[data-whatsapp-cta]:visible")).toHaveCount(1);
  expect(await page.locator("aside").evaluate((e) => getComputedStyle(e).position)).toBe("sticky");
  await page.screenshot({ path: `${SHOTS}/v2-offer-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: "networkidle" });
  const bar = page.locator("main a[data-whatsapp-cta]:visible");
  await expect(bar).toHaveCount(1);
  expect(await bar.evaluate((e) => getComputedStyle(e.parentElement!).position)).toBe("fixed");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS}/v2-offer-390.png`, fullPage: true });
});
