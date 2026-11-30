import { SettingsFrame } from "@/features/admin/SettingsTabs";
import { createClient } from "@/lib/supabase/server";
import { Forbidden, guard, OWNER_ONLY } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { Modal } from "@/features/admin/Modal";
import { IconPlus } from "@/features/admin/icons";
import { Badge, Field, FilterChips, inputCls, LoadError, Pagination, SearchBox } from "@/features/admin/ui";
import { cleanSearch, one, pageOf, PAGE_SIZE, pick, rangeOf, type SP } from "@/features/admin/query";
import { fmtDate } from "@/features/admin/format";
import { ROLE_LABEL } from "@/features/admin/labels";
import { bidiDir } from "@/lib/bidi";
import { Constants, type Database } from "@/types/database";
import { createUserAccount, setUserDisabled, setUserRole, setUserPassword } from "./actions";

type Role = Database["public"]["Enums"]["app_role"];
const ACCOUNT_ROLES = ["owner", "admin", "staff", "customer"] as const satisfies readonly Role[];

/** What each role may do: the product's existing wording (was the role field's hint), one line per role. */
const ROLE_SCOPE: Record<Role, string> = {
  owner: "كل شي.",
  admin: "المحتوى والمناسبات.",
  staff: "المناسبات المكلّف فيها.",
  customer: "البوابة بس.",
};

const addBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-navy px-5 text-sm font-semibold text-ivory transition-colors hover:bg-ink-2";
const moreBtn =
  "inline-flex size-11 items-center justify-center rounded-lg border border-cream-line bg-[#fffdf8] text-on-cream transition-colors hover:border-on-cream-muted";

function RoleScopeList() {
  return (
    <dl data-testid="role-scope" className="grid gap-x-4 gap-y-1.5 rounded-lg border border-cream-line bg-cream-2/60 p-3 text-sm sm:grid-cols-[auto_1fr]">
      {ACCOUNT_ROLES.map((r) => (
        <div key={r} className="contents">
          <dt className="font-semibold">{ROLE_LABEL[r]}</dt>
          <dd className="text-on-cream-muted">{ROLE_SCOPE[r]}</dd>
        </div>
      ))}
    </dl>
  );
}

function PasswordFields({ hint }: { hint: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="كلمة السر" hint={hint}>
        <input name="password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" className={inputCls} />
      </Field>
      <Field label="تأكيد كلمة السر">
        <input name="confirm" type="password" required minLength={10} maxLength={72} autoComplete="new-password" className={inputCls} />
      </Field>
    </div>
  );
}

function AddUserDialog() {
  return (
    <Modal
      title="إضافة مستخدم"
      testId="add-user"
      trigger={
        <>
          <IconPlus size={18} /> إضافة مستخدم
        </>
      }
      triggerClassName={addBtn}
    >
      <ActionForm action={createUserAccount} submitLabel="إنشاء الحساب" kind="primary" resetOnSuccess testId="create-account-form">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الاسم">
            <input name="full_name" required minLength={2} maxLength={120} autoComplete="off" className={inputCls} />
          </Field>
          <Field label="الإيميل" hint="بيستعمله للدخول.">
            <input name="email" type="email" required dir="ltr" autoComplete="off" className={inputCls} />
          </Field>
        </div>
        <Field label="الصلاحية">
          <select name="role" defaultValue="admin" className={inputCls} aria-describedby="role-scope-help">
            {ACCOUNT_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <div id="role-scope-help">
          <p className="mb-2 text-sm font-semibold">صلاحيات كل دور</p>
          <RoleScopeList />
        </div>
        <PasswordFields hint="10 أحرف على الأقل. ابعتها للشخص بطريقة آمنة." />
      </ActionForm>
    </Modal>
  );
}

type Row = { id: string; full_name: string | null; phone: string | null; role: Role; disabled: boolean; mfa_required: boolean; created_at: string };

/** Per-row actions in a centred dialog (the table scrolls sideways on phones, so a dropdown would be clipped). */
function UserActions({ u }: { u: Row }) {
  const name = u.full_name ?? "مستخدم";
  return (
    <Modal
      title={`إدارة حساب: ${name}`}
      testId="user-actions"
      trigger={
        <>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
          <span className="sr-only">إجراءات: {name}</span>
        </>
      }
      triggerClassName={moreBtn}
    >
      <div className="space-y-6">
        <section aria-labelledby={`role-${u.id}`} className="space-y-3">
          <h3 id={`role-${u.id}`} className="font-semibold">الدور</h3>
          <ActionForm action={setUserRole} submitLabel="تغيير الدور" kind="secondary" testId="change-role" confirm={{ title: "تغيير دور هذا المستخدم؟", body: "يغيّر ما يمكنه رؤيته وتعديله فوراً." }}>
            <input type="hidden" name="id" value={u.id} />
            <Field label="الدور">
              <select name="role" defaultValue={u.role} className={inputCls}>
                {Constants.public.Enums.app_role.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </Field>
            <RoleScopeList />
          </ActionForm>
        </section>
        <section aria-labelledby={`pw-${u.id}`} className="space-y-3 border-t border-cream-line pt-5" data-testid="set-password">
          <h3 id={`pw-${u.id}`} className="font-semibold">تعيين كلمة سر</h3>
          <ActionForm action={setUserPassword} submitLabel="حفظ كلمة السر" kind="primary" resetOnSuccess>
            <input type="hidden" name="id" value={u.id} />
            <PasswordFields hint="10 أحرف على الأقل." />
          </ActionForm>
        </section>
        <section aria-labelledby={`st-${u.id}`} className="space-y-3 border-t border-cream-line pt-5">
          <h3 id={`st-${u.id}`} className="font-semibold">حالة الحساب</h3>
          <ActionForm
            action={setUserDisabled}
            submitLabel={u.disabled ? "إعادة تفعيل" : "تعطيل"}
            kind={u.disabled ? "ghost" : "danger"}
            testId="set-disabled"
            confirm={u.disabled ? undefined : { title: "تعطيل هذا الحساب؟", body: "يفقد الوصول فوراً لكل البيانات. يمكن إعادة التفعيل لاحقاً.", confirmLabel: "تعطيل" }}
          >
            <input type="hidden" name="id" value={u.id} />
            <input type="hidden" name="disabled" value={u.disabled ? "0" : "1"} />
          </ActionForm>
        </section>
      </div>
    </Modal>
  );
}

const HEAD = ["المستخدم", "الدور", "الحالة", "أُنشئ", "إجراءات"];

export async function UsersPage({ searchParams }: { searchParams: SP }) {
  const session = await guard(OWNER_ONLY);
  if (!session) return <Forbidden />;
  const sp = await searchParams;
  const role = pick(one(sp.role), Constants.public.Enums.app_role);
  const q = cleanSearch(one(sp.q));
  const page = pageOf(sp.page);
  const sb = await createClient();
  let query = sb.from("profiles").select("id, full_name, phone, role, disabled, mfa_required, created_at", { count: "exact" }).order("created_at", { ascending: false });
  if (role) query = query.eq("role", role);
  if (q) query = query.or(`full_name.ilike.*${q}*,phone.ilike.*${q}*`);
  const { data, count, error } = await query.range(...rangeOf(page));
  const params = { role: role ?? "", q };
  return (
    <SettingsFrame current="/admin/users" title="المستخدمون والصلاحيات" lead="أي تغيير هنا يسري فوراً ويُسجّل في سجل التدقيق." actions={<AddUserDialog />}>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SearchBox base="/admin/users" q={q} params={params} />
        <FilterChips base="/admin/users" param="role" current={role ?? ""} params={params} options={Constants.public.Enums.app_role.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
      </div>
      {error ? (
        <LoadError />
      ) : (
        <>
          <div role="region" tabIndex={0} aria-label="جدول المستخدمين" className="relative overflow-x-auto rounded-xl border border-cream-line bg-[#fffdf8]">
            <table className="w-full min-w-[680px] border-collapse text-sm" data-testid="users-table">
              <thead>
                <tr className="bg-cream-2 text-xs text-on-cream-muted">
                  {HEAD.map((h, i) => (
                    <th key={h} scope="col" className={`px-4 py-3 font-semibold ${i === HEAD.length - 1 ? "text-center" : "text-start"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="[&>tr]:border-t [&>tr]:border-cream-line [&_td]:px-4 [&_td]:py-3.5 [&_td]:align-middle">
                {data?.map((u) => {
                  const self = u.id === session.userId;
                  const name = u.full_name ?? "—";
                  return (
                    <tr key={u.id} data-testid="user-row">
                      <td>
                        <div className="flex items-center gap-3">
                          <span aria-hidden="true" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-lg font-semibold text-gold-press ${self ? "bg-gold/25" : "bg-cream-2"}`}>
                            {(u.full_name ?? "").match(/[\p{L}\p{N}]/u)?.[0] ?? "؟"}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold">
                              <bdi dir={bidiDir(name)}>{name}</bdi>
                              {self ? <span className="ms-1 text-xs font-normal text-on-cream-muted">(أنت)</span> : null}
                            </p>
                            <p dir="ltr" className="text-end text-xs text-on-cream-muted">{u.phone ?? "—"}</p>
                          </div>
                        </div>
                      </td>
                      <td className="font-semibold" data-testid="user-role">{self ? <Badge tone="ink">{ROLE_LABEL[u.role]}</Badge> : ROLE_LABEL[u.role]}</td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {u.disabled ? <Badge tone="danger">معطّل</Badge> : <Badge tone="success">فعّال</Badge>}
                          {u.mfa_required ? <Badge>تحقق بخطوتين</Badge> : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-on-cream-muted">{fmtDate(u.created_at)}</td>
                      <td className="text-center">{self ? <span aria-label="لا إجراءات على حسابك هنا">—</span> : <UserActions u={u} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!data?.length ? <p className="px-4 py-8 text-center text-on-cream-muted">لا توجد سجلات مطابقة.</p> : null}
          </div>
          <Pagination base="/admin/users" page={page} total={count ?? 0} size={PAGE_SIZE} params={params} />
        </>
      )}
    </SettingsFrame>
  );
}
