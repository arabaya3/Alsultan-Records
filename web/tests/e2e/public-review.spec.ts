import { expect, test } from "@playwright/test";

/**
 * «أعطينا رأيك» (owner, 2026-12-31) and the «فل بكج» / «مناسبة أخرى» booking options.
 * Runs on an isolated stack only (see sultan-e2e): the review submission writes a pending row.
 *   BASE_URL=http://localhost:3700 npx playwright test tests/e2e/public-review.spec.ts
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3700";

test("review form: field errors, then a pending submission that is not shown on the site", async ({ page }) => {
  await page.goto(`${BASE}/review`);
  const form = page.locator("[data-review-form]");
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "أرسل رأيك" }).click();
  await expect(form.locator("[aria-invalid=true]")).not.toHaveCount(0);
  await form.getByLabel("اسمك الأول *").fill("اختبار آلي");
  await form.getByLabel("المناسبة").fill("عرس");
  const text = `رأي اختبار ${Date.now()}`;
  await form.getByLabel("رأيك *").fill(text);
  await form.getByRole("button", { name: "أرسل رأيك" }).click();
  await expect(page.locator("[data-review-done]")).toBeVisible();
  await page.goto(BASE);
  await expect(page.locator("main")).not.toContainText(text);
});

test("booking: «فل بكج» lists what it includes; «مناسبة أخرى» asks what the customer wants", async ({ page }) => {
  await page.goto(`${BASE}/book`);
  const form = page.locator("[data-booking-form]");
  test.skip(!(await form.count()), "no WhatsApp number in the settings");
  const select = form.getByLabel("نوع المناسبة *");
  await expect(select.locator("option")).toHaveText(["اختر", "فل بكج", "مناسبة أخرى"]);
  await select.selectOption("فل بكج");
  await expect(form).toContainText("يتضمن: تعليلة، سهرة رجال أو غدا، حنّة، تصوير برومو وصالون، جلسة للعرسان، طلعة للعرسان");
  await select.selectOption("مناسبة أخرى");
  await expect(form.getByLabel("اكتب المناسبة التي تريدها *")).toBeVisible();
});
