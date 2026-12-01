import { expect, test } from "@playwright/test";
import { BASE, db, newLoggedIn, psql } from "./qa-helpers";

/**
 * /admin/users layout: «إضافة مستخدم» opens the account form in a centred dialog; each row's «⋯» opens its actions
 * (role, password, disable/enable) in a dialog. LOCAL STACK ONLY.
 *   BASE_URL=http://localhost:3401 E2E_DB_CONTAINER=supabase_db_<stack> npx playwright test admin-users-ui --project=chromium
 */
test.describe.configure({ mode: "serial" });

const STAMP = Date.now().toString(36);
const T = { email: `e2e-users-ui-${STAMP}@example.com`, name: `مستخدم واجهة ${STAMP}` };
let targetId = "";

test.beforeAll(async () => {
  const { data, error } = await db.auth.admin.createUser({ email: T.email, password: `UiTest!${STAMP}xyz`, email_confirm: true });
  if (error) throw error;
  targetId = data.user.id;
  psql(`update public.profiles set full_name = '${T.name}', role = 'staff' where id = '${targetId}'`);
});
test.afterAll(async () => {
  if (targetId) await db.auth.admin.deleteUser(targetId);
});

const overflow = (p: import("@playwright/test").Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("U1 the create form is not on the page until «إضافة مستخدم» opens it; focus enters, stays inside, returns", async ({ browser }) => {
  const page = await newLoggedIn(browser, "owner", "/admin/users");
  await expect(page.getByTestId("users-table")).toBeVisible();
  await expect(page.getByTestId("create-account-form")).toBeHidden();
  const opener = page.getByTestId("add-user-open");
  await opener.click();
  const dialog = page.getByTestId("add-user");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "إضافة مستخدم" })).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog[open]"))).toBe(true);
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    // Focus never reaches the page behind the modal (it may sit on the browser chrome between cycles).
    expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest("dialog[open]"))).toBe(true);
  }
  // The real role scopes are listed, one per role.
  await expect(dialog.getByTestId("role-scope").locator("dt")).toHaveText(["المالك", "مدير", "طاقم", "عميل"]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await page.context().close();
});

test("U2 a refused create keeps the dialog open with the typed values and shows no success", async ({ browser }) => {
  const page = await newLoggedIn(browser, "owner", "/admin/users");
  await page.getByTestId("add-user-open").click();
  const form = page.getByTestId("create-account-form");
  await form.locator('input[name="full_name"]').fill("اختبار رفض");
  await form.locator('input[name="email"]').fill(`e2e-refused-${STAMP}@example.com`);
  await form.locator('input[name="password"]').fill("Refused!123456");
  await form.locator('input[name="confirm"]').fill("Different!123456");
  await form.getByRole("button", { name: "إنشاء الحساب" }).click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "0");
  await expect(form.getByTestId("action-msg")).toContainText("كلمتا السر غير متطابقتين");
  await expect(page.getByTestId("add-user")).toBeVisible();
  await expect(form.locator('input[name="full_name"]')).toHaveValue("اختبار رفض");
  expect((await db.auth.admin.listUsers({ perPage: 1000 })).data.users.some((u) => u.email === `e2e-refused-${STAMP}@example.com`)).toBe(false);
  await page.context().close();
});

test("U3 role change from the row dialog asks first, applies on confirm and is audited", async ({ browser }) => {
  const before = (await db.from("audit_events").select("id").eq("entity_id", targetId)).data!.length;
  const page = await newLoggedIn(browser, "owner", "/admin/users");
  const row = page.getByTestId("user-row").filter({ hasText: T.name });
  await expect(row.getByTestId("user-role")).toHaveText("طاقم");
  const opener = row.getByTestId("user-actions-open");
  await opener.click();
  const dlg = page.locator("dialog[open]");
  const form = dlg.getByTestId("change-role");
  await form.locator('select[name="role"]').selectOption("customer");
  await form.getByRole("button", { name: "تغيير الدور" }).click();
  // «تراجع» leaves the role unchanged.
  await page.getByRole("button", { name: "لا، ارجع" }).click();
  expect((await db.from("profiles").select("role").eq("id", targetId).single()).data!.role).toBe("staff");
  await form.getByRole("button", { name: "تغيير الدور" }).click();
  await form.getByTestId("confirm-yes").click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  expect((await db.from("profiles").select("role").eq("id", targetId).single()).data!.role).toBe("customer");
  expect((await db.from("audit_events").select("id").eq("entity_id", targetId)).data!.length).toBeGreaterThan(before);
  await page.goto(`${BASE}/admin/users`);
  await expect(page.getByTestId("user-row").filter({ hasText: T.name }).getByTestId("user-role")).toHaveText("عميل");
  await page.context().close();
});

test("U4 disable asks first; re-enable does not; the badge follows the server", async ({ browser }) => {
  const page = await newLoggedIn(browser, "owner", "/admin/users");
  const row = page.getByTestId("user-row").filter({ hasText: T.name });
  await row.getByTestId("user-actions-open").click();
  let form = page.locator("dialog[open]").getByTestId("set-disabled");
  await form.getByRole("button", { name: "تعطيل" }).click();
  await form.getByTestId("confirm-yes").click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  expect((await db.from("profiles").select("disabled").eq("id", targetId).single()).data!.disabled).toBe(true);
  await page.goto(`${BASE}/admin/users`);
  const row2 = page.getByTestId("user-row").filter({ hasText: T.name });
  await expect(row2).toContainText("معطّل");
  await row2.getByTestId("user-actions-open").click();
  form = page.locator("dialog[open]").getByTestId("set-disabled");
  await form.getByRole("button", { name: "إعادة تفعيل" }).click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  expect((await db.from("profiles").select("disabled").eq("id", targetId).single()).data!.disabled).toBe(false);
  await page.context().close();
});

test("U5 the owner's own row has no actions (cannot change own role or disable self)", async ({ browser }) => {
  const page = await newLoggedIn(browser, "owner", "/admin/users");
  const self = page.getByTestId("user-row").filter({ hasText: "(أنت)" });
  await expect(self).toHaveCount(1);
  await expect(self.getByTestId("user-actions-open")).toHaveCount(0);
  await page.context().close();
});

for (const width of [360, 390]) {
  test(`U6 no page-level horizontal scroll at ${width}px; the opener and the dialog fit`, async ({ browser }) => {
    const page = await newLoggedIn(browser, "owner", "/admin/users", width);
    await page.goto(`${BASE}/admin/users`, { waitUntil: "networkidle" });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByTestId("add-user-open").click();
    const b = await page.getByTestId("add-user").boundingBox();
    expect(b && b.x >= 0 && b.x + b.width <= width).toBeTruthy();
    await page.context().close();
  });
}
