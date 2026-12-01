import { expect, test } from "@playwright/test";
import { db, newLoggedIn } from "./qa-helpers";

/** «+ عميل جديد» in the new-event form (admin redesign, migration 0049): customer and event are saved together. */
const NAME = `عميل جديد ${Date.now().toString().slice(-6)}`;

test.afterAll(async () => {
  const c = (await db.from("customers").select("id").eq("full_name", NAME)).data ?? [];
  for (const { id } of c) {
    await db.from("events").delete().eq("customer_id", id);
    await db.from("customers").delete().eq("id", id);
  }
});

test("EN1: a new customer typed in the event form is created with the event; a refused event leaves no customer", async ({ browser }) => {
  const page = await newLoggedIn(browser, "admin", "/admin/events/new");
  const choice = page.getByTestId("customer-choice");
  await choice.getByTestId("customer-new").click();
  await choice.locator('input[name="new_full_name"]').fill(NAME);
  await choice.locator('input[name="new_phone"]').fill("0599123456");

  // Refused event (slug in the wrong form): nothing is saved.
  await page.locator('input[name="title"]').fill("عرس عميل جديد");
  const slug = page.locator('input[name="public_slug"]'); // inside the closed «SEO» details
  await slug.evaluate((el: HTMLInputElement) => { el.removeAttribute("pattern"); el.value = "ليس-رابطاً"; });
  await page.getByRole("button", { name: "إنشاء المناسبة" }).click();
  await expect(page.getByTestId("action-msg")).toHaveAttribute("data-ok", "0");
  expect((await db.from("customers").select("id").eq("full_name", NAME)).data).toHaveLength(0);

  await slug.evaluate((el: HTMLInputElement) => { el.value = ""; });
  await page.getByRole("button", { name: "إنشاء المناسبة" }).click();
  await page.waitForURL(/\/admin\/events\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  const ev = (await db.from("events").select("title, customers(full_name, phone)").eq("id", id).single()).data as unknown as { title: string; customers: { full_name: string; phone: string } };
  expect(ev).toEqual({ title: "عرس عميل جديد", customers: { full_name: NAME, phone: "0599123456" } });
  await page.context().close();
});

test("EN2: calendar «+ مناسبة في هذا اليوم» opens the new-event form dated on that day", async ({ browser }) => {
  const page = await newLoggedIn(browser, "admin", "/admin/calendar?month=2026-12&day=20");
  await page.getByTestId("calendar-add-on-day").click();
  await page.waitForURL(/\/admin\/events\/new\?date=2026-12-20$/);
  await expect(page.locator('input[name="event_date"]')).toHaveValue("2026-12-20");
  await page.context().close();
});
