import Link from "next/link";
import { PriceField } from "@/features/quotes/price-quote-ui";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, btn, Card, DL, EmptyState, Field, inputCls, LoadError, PageHeader, Pagination, RowLink, SearchBox } from "@/features/admin/ui";
import { Modal, ModalCancel } from "@/features/admin/Modal";
import { StatusPill } from "@/features/admin/StatusPill";
import { IconCalendar, IconEdit, IconEye, IconLink, IconMail, IconPhone, IconPinMap, IconPlus, IconUsers } from "@/features/admin/icons";
import { cleanSearch, one, pageOf, PAGE_SIZE, rangeOf, type IdParams, type SP } from "@/features/admin/query";
import { fmtDate } from "@/features/admin/format";
import { BOOKING_STATUS, CONTRACT_STATUS, EVENT_STATUS, eventTypeLabel, QUOTE_STATUS, REVIEW_STATUS } from "@/features/admin/labels";
import { formatMinor } from "@/features/admin/money";
import { dateFilterParams, hasDateFilter, nextDay, parseCustomerDateFilter } from "./date-filter";
import { isUuid } from "@/features/admin/result";
import { loadLists } from "@/features/options/queries";
import { selectOptions } from "@/features/options/lists";
import { OptionSelect } from "@/features/options/OptionSelect";
import { createCustomer, deleteCustomer, linkCustomerUser, updateCustomer, updateCustomerNotes } from "./actions";

const CUSTOMER_COLS = "id, user_id, full_name, phone, email, city, created_at";
/** Upper bound on events read to resolve an event-date filter (keeps the `in` list URL-sized). */
const EVENT_FILTER_MAX = 500;

export async function CustomersList({ searchParams }: { searchParams: SP }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sp = await searchParams;
  const q = cleanSearch(one(sp.q));
  const page = pageOf(sp.page);
  const df = parseCustomerDateFilter({ by: one(sp.by), from: one(sp.from), to: one(sp.to) });
  const dated = hasDateFilter(df);
  const sb = await createClient();
  let query = sb.from("customers").select(CUSTOMER_COLS, { count: "exact" }).order("created_at", { ascending: false });
  if (q) query = query.or(`full_name.ilike.*${q}*,phone.ilike.*${q}*,email.ilike.*${q}*`);
  let eventIdsError = false;
  if (dated && df.by === "created") {
    if (df.from) query = query.gte("created_at", df.from);
    if (df.to) query = query.lt("created_at", nextDay(df.to));
  } else if (dated) {
    // Customers with at least one (non-trashed) event in the range.
    let ev = sb.from("events").select("customer_id").is("deleted_at", null).limit(EVENT_FILTER_MAX);
    if (df.from) ev = ev.gte("event_date", df.from);
    if (df.to) ev = ev.lte("event_date", df.to);
    const r = await ev;
    eventIdsError = !!r.error;
    const ids = [...new Set((r.data ?? []).map((e) => e.customer_id))];
    // No match: filter on an impossible id so count/pagination stay correct (0).
    query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  const res = await query.range(...rangeOf(page));
  const { data, count } = res;
  const error = res.error || eventIdsError;
  const params = { q, ...dateFilterParams(df) };
  const filtered = Boolean(q || dated);
  const cols = "md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_7rem_8rem_7.5rem_10rem]";
  return (
    <>
      <PageHeader
        title="العملاء"
        lead="ابحث عن العملاء وراجع بياناتهم بسهولة."
        actions={
          <Link className={btn("primary", "px-6 text-base")} href="/admin/customers/new">
            <IconPlus /> عميل جديد
          </Link>
        }
      />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SearchBox base="/admin/customers" q={q} params={params} placeholder="ابحث بالاسم أو الهاتف أو البريد" />
        {!error ? (
          <p className="text-sm text-adm-muted" data-testid="customers-count">
            {(count ?? 0).toLocaleString("en-US")} عميل
          </p>
        ) : null}
      </div>
      <form action="/admin/customers" method="get" className="mb-5 flex flex-wrap items-end gap-3" aria-label="تصفية العملاء بالتاريخ" data-testid="customers-date-filter">
        {q ? <input type="hidden" name="q" value={q} /> : null}
        <Field label="حسب">
          <select name="by" defaultValue={df.by} className={inputCls}>
            <option value="event">تاريخ المناسبة</option>
            <option value="created">تاريخ الإضافة</option>
          </select>
        </Field>
        <Field label="من">
          <input name="from" type="date" defaultValue={df.from} className={inputCls} />
        </Field>
        <Field label="إلى">
          <input name="to" type="date" defaultValue={df.to} className={inputCls} />
        </Field>
        <button type="submit" className={btn("ghost", "min-h-11")}>تصفية</button>
        {dated ? (
          <Link href={q ? `/admin/customers?q=${encodeURIComponent(q)}` : "/admin/customers"} className={btn("ghost", "min-h-11")}>
            إلغاء التصفية
          </Link>
        ) : null}
      </form>
      {error ? (
        <LoadError what="العملاء" />
      ) : data?.length ? (
        <>
          <div className="overflow-hidden rounded-2xl border border-adm-ink/10 bg-adm-card shadow-[0_8px_24px_-20px_rgb(60_45_20/0.4)]">
            <div aria-hidden="true" className={`hidden gap-3 bg-adm-ground px-5 py-3 text-sm font-semibold text-adm-muted md:grid ${cols}`}>
              <span>الاسم</span>
              <span>بيانات التواصل</span>
              <span>المدينة</span>
              <span>حالة الحساب</span>
              <span>تاريخ الإضافة</span>
              <span />
            </div>
            <ul aria-label="العملاء" className="divide-y divide-adm-ink/10" data-testid="customers-list">
              {data.map((c) => (
                <li key={c.id} className={`grid items-center gap-x-3 gap-y-2 px-5 py-3 ${cols}`} data-testid="customer-row">
                  <span className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-adm-gold/30 text-lg font-semibold text-adm-gold-deep">
                      {initial(c.full_name)}
                    </span>
                    <RowLink href={`/admin/customers/${c.id}`}>{c.full_name}</RowLink>
                  </span>
                  <span className="flex min-w-0 items-center gap-2 text-sm">
                    {c.email ? (
                      <>
                        <span className="shrink-0 text-adm-muted"><IconMail /></span>
                        <span dir="ltr" className="truncate" title={c.email}>{c.email}</span>
                      </>
                    ) : c.phone ? (
                      <>
                        <span className="shrink-0 text-adm-muted"><IconPhone /></span>
                        <span dir="ltr">{c.phone}</span>
                      </>
                    ) : (
                      <span className="text-adm-muted">—</span>
                    )}
                  </span>
                  <span className="text-sm">{c.city ?? "—"}</span>
                  <span>
                    {c.user_id ? <StatusPill tone="success" label="مرتبط" icon={<IconLink size={14} />} /> : <StatusPill label="بدون حساب" icon={null} />}
                  </span>
                  <span className="text-sm" dir="ltr" style={{ textAlign: "end" }}>{fmtDate(c.created_at)}</span>
                  <span className="md:justify-self-end">
                    <Modal
                      title="بيانات العميل"
                      size="sm"
                      testId={`customer-${c.id}`}
                      trigger={
                        <>
                          <IconEye size={16} /> عرض التفاصيل
                        </>
                      }
                      triggerClassName="inline-flex min-h-11 items-center gap-2 rounded-lg border border-adm-ink/10 bg-adm-card px-3 text-sm font-semibold hover:border-on-cream-muted"
                    >
                      <div className="flex flex-col items-center text-center">
                        <span aria-hidden="true" className="inline-flex size-16 items-center justify-center rounded-full bg-adm-gold/30 text-2xl font-semibold text-adm-gold-deep">
                          {initial(c.full_name)}
                        </span>
                        <p className="mt-2 text-xl font-semibold">{c.full_name}</p>
                      </div>
                      <dl className="mt-4 divide-y divide-adm-ink/10 rounded-xl border border-adm-ink/10 bg-adm-card text-sm">
                        <Detail icon={<IconPhone />} label="الهاتف" value={c.phone ? <span dir="ltr">{c.phone}</span> : "—"} />
                        <Detail icon={<IconMail />} label="البريد" value={c.email ? <span dir="ltr" className="break-all">{c.email}</span> : "—"} />
                        <Detail icon={<IconPinMap />} label="المدينة" value={c.city ?? "—"} />
                        <Detail icon={<IconCalendar />} label="تاريخ الإضافة" value={<span dir="ltr">{fmtDate(c.created_at)}</span>} />
                        <Detail icon={<IconLink />} label="حالة الحساب" value={c.user_id ? <StatusPill tone="success" label="مرتبط" icon={<IconLink size={14} />} /> : <StatusPill label="بدون حساب" icon={null} />} />
                      </dl>
                      <div className="mt-5 flex flex-wrap justify-between gap-2">
                        <Link href={`/admin/customers/${c.id}`} className={btn("primary", "px-6")}>
                          <IconEdit size={16} /> تعديل البيانات
                        </Link>
                        <ModalCancel label="إغلاق" />
                      </div>
                    </Modal>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Pagination base="/admin/customers" page={page} total={count ?? 0} size={PAGE_SIZE} params={params} />
        </>
      ) : (
        <div className="rounded-2xl border border-adm-ink/10 bg-adm-card">
          <EmptyState icon={<IconUsers size={40} />} title={filtered ? "لا يوجد عملاء مطابقون" : "لا يوجد عملاء بعد"} body={filtered ? "جرّب البحث أو نطاق التاريخ بطريقة أخرى." : "أضف أول عميل من «عميل جديد»."} />
        </div>
      )}
    </>
  );
}

const initial = (name: string) => (name.replace(/^\[[^\]]*\]\s*/, "").trim()[0] ?? "؟").toUpperCase();

function Detail({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="flex items-center gap-2 text-adm-muted">
        <span aria-hidden="true">{icon}</span>
        {label}
      </dt>
      <dd className="min-w-0 text-end font-medium">{value}</dd>
    </div>
  );
}

/** «المدينة» uses the same editable city list as the events (migration 0062); a city not in the list stays selectable. */
async function CustomerFields({ c }: { c?: { full_name: string; phone: string | null; email: string | null; city: string | null } }) {
  const lists = await loadLists();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="الاسم الكامل"><input name="full_name" required maxLength={200} defaultValue={c?.full_name} className={inputCls} /></Field>
      <Field label="الهاتف"><input name="phone" dir="ltr" maxLength={32} defaultValue={c?.phone ?? ""} className={inputCls} /></Field>
      <Field label="البريد الإلكتروني"><input name="email" type="email" dir="ltr" defaultValue={c?.email ?? ""} className={inputCls} /></Field>
      <OptionSelect name="city" label="المدينة" listKey="city" options={selectOptions(lists.city, c?.city)} defaultValue={c?.city ?? ""} allowEmpty canAdd testId="customer-city-select" />
    </div>
  );
}

export async function CustomerNew() {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  return (
    <>
      <PageHeader title="عميل جديد" back={{ href: "/admin/customers", label: "العملاء" }} />
      <Card>
        <ActionForm action={createCustomer} submitLabel="حفظ العميل" kind="primary">
          <CustomerFields />
          <PriceField />
          <Field label="ملاحظات داخلية (لا يراها العميل)"><textarea name="notes" rows={3} className={inputCls} /></Field>
        </ActionForm>
      </Card>
    </>
  );
}

const RELATED_MAX = 20;

export async function CustomerDetail({ params }: { params: IdParams }) {
  const session = await guard(ADMIN_ROLES);
  if (!session) return <Forbidden />;
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sb = await createClient();
  const [c, notes, events, profiles, quotes, contracts, payments, bookings, reviews] = await Promise.all([
    sb.from("customers").select(CUSTOMER_COLS).eq("id", id).maybeSingle(),
    sb.from("customer_internal_notes").select("notes").eq("customer_id", id).maybeSingle(),
    sb.from("events").select("id, title, event_type, event_date, status, deleted_at").eq("customer_id", id).order("event_date", { ascending: false }).limit(50),
    sb.from("profiles").select("id, full_name, phone").eq("role", "customer").eq("disabled", false).order("created_at", { ascending: false }).limit(200),
    sb.from("quotes").select("id, quote_no, status, total, currency, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(RELATED_MAX),
    sb.from("contracts").select("id, status, created_at, approved_at, event_id").eq("customer_id", id).order("created_at", { ascending: false }).limit(RELATED_MAX),
    sb.from("payments").select("id, kind, amount, currency, method, received_at").eq("customer_id", id).order("received_at", { ascending: false }).limit(200),
    sb.from("booking_requests").select("id, tracking_code, event_type, event_date, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(RELATED_MAX),
    sb.from("reviews").select("id, rating, body, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(RELATED_MAX),
  ]);
  if (c.error) return <LoadError what="العميل" />;
  if (!c.data) notFound();
  const cust = c.data;
  const linked = profiles.data?.find((p) => p.id === cust.user_id);
  const eventIds = (events.data ?? []).map((e) => e.id);
  // Agreed price per event: same admin-only RPC (and rule) as the events list.
  const priceRes = eventIds.length ? await sb.rpc("admin_event_prices", { p_ids: eventIds }) : { data: [] as { event_id: string; amount: number | null; currency: string }[] };
  const prices = new Map((priceRes.data ?? []).map((x) => [x.event_id, x]));
  const currency = payments.data?.[0]?.currency ?? priceRes.data?.find((x) => x.amount != null)?.currency ?? "ILS";
  const agreed = (priceRes.data ?? []).reduce((sum, x) => sum + (x.amount ?? 0), 0);
  const paid = (payments.data ?? []).reduce((sum, x) => sum + (x.kind === "refund" ? -x.amount : x.amount), 0);
  const eventTitle = new Map((events.data ?? []).map((e) => [e.id, e.title]));

  return (
    <>
      <PageHeader
        title={cust.full_name}
        back={{ href: "/admin/customers", label: "العملاء" }}
        actions={<Link className={btn("primary")} href={`/admin/events/new?customer=${cust.id}`}>مناسبة جديدة</Link>}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="بيانات التواصل">
          <ActionForm action={updateCustomer} submitLabel="حفظ">
            <input type="hidden" name="id" value={cust.id} />
            <CustomerFields c={cust} />
          </ActionForm>
        </Card>
        <Card title="ملاحظات داخلية">
          <ActionForm action={updateCustomerNotes} submitLabel="حفظ الملاحظات">
            <input type="hidden" name="id" value={cust.id} />
            <label className="sr-only" htmlFor="cust-notes">ملاحظات</label>
            <textarea id="cust-notes" name="notes" rows={6} defaultValue={notes.data?.notes ?? ""} className={inputCls} />
            <p className="text-[13px] text-adm-muted">تظهر للإدارة والطاقم المكلّف فقط، ولا تظهر للعميل.</p>
          </ActionForm>
        </Card>
        <Card title="المناسبات" id="events">
          {events.data?.length ? (
            <ul className="divide-y divide-adm-ink/10 text-sm" data-testid="customer-events">
              {events.data.map((e) => {
                const price = prices.get(e.id);
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <RowLink href={`/admin/events/${e.id}`}>{e.title}</RowLink>
                    <span className="flex flex-wrap items-center gap-2 text-adm-muted">
                      {eventTypeLabel(e.event_type)} · {fmtDate(e.event_date)} · {price?.amount != null ? formatMinor(price.amount, price.currency) : "السعر غير محدد"}
                      <Badge>{EVENT_STATUS[e.status]}</Badge>
                      {e.deleted_at ? <Badge tone="danger">في السلة</Badge> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-adm-muted">لا توجد مناسبات بعد.</p>
          )}
        </Card>
        <Card title="الملخص المالي" id="finance">
          <DL
            items={[
              ["المتفق عليه (مجموع أسعار المناسبات)", formatMinor(agreed, currency)],
              ["المدفوع (بعد المرتجعات)", formatMinor(paid, currency)],
              ["المتبقي", formatMinor(agreed - paid, currency)],
            ]}
          />
          {payments.data?.length ? (
            <ul className="mt-3 divide-y divide-adm-ink/10 text-sm" data-testid="customer-payments">
              {payments.data.slice(0, RELATED_MAX).map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{x.kind === "refund" ? "مرتجع" : "دفعة"} · {x.method}</span>
                  <span className="text-adm-muted"><span dir="ltr">{fmtDate(x.received_at)}</span> · {formatMinor(x.kind === "refund" ? -x.amount : x.amount, x.currency)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-adm-muted">لا توجد دفعات مسجلة.</p>
          )}
          <p className="mt-3"><RowLink href="/admin/finance">المالية</RowLink></p>
        </Card>
        <Card title="عروض الأسعار" id="quotes">
          {quotes.data?.length ? (
            <ul className="divide-y divide-adm-ink/10 text-sm" data-testid="customer-quotes">
              {quotes.data.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <RowLink href={`/admin/quotes/${x.id}`}><span dir="ltr">{x.quote_no}</span></RowLink>
                  <span className="flex items-center gap-2 text-adm-muted">
                    {formatMinor(x.total, x.currency)} · <span dir="ltr">{fmtDate(x.created_at)}</span> <Badge>{QUOTE_STATUS[x.status]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-adm-muted">لا توجد عروض أسعار.</p>
          )}
          <p className="mt-3"><RowLink href="/admin/quotes">كل عروض الأسعار</RowLink></p>
        </Card>
        <Card title="العقود" id="contracts">
          {contracts.data?.length ? (
            <ul className="divide-y divide-adm-ink/10 text-sm" data-testid="customer-contracts">
              {contracts.data.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <RowLink href={`/admin/contracts/${x.id}`}>{(x.event_id && eventTitle.get(x.event_id)) || "عقد"}</RowLink>
                  <span className="flex items-center gap-2 text-adm-muted">
                    <span dir="ltr">{fmtDate(x.approved_at ?? x.created_at)}</span> <Badge>{CONTRACT_STATUS[x.status]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-adm-muted">لا توجد عقود.</p>
          )}
        </Card>
        <Card title="طلبات الحجز" id="bookings">
          {bookings.data?.length ? (
            <ul className="divide-y divide-adm-ink/10 text-sm" data-testid="customer-bookings">
              {bookings.data.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <RowLink href={`/admin/bookings/${x.id}`}>{eventTypeLabel(x.event_type)} · <span dir="ltr">{x.tracking_code}</span></RowLink>
                  <span className="flex items-center gap-2 text-adm-muted">
                    {fmtDate(x.event_date)} <Badge>{BOOKING_STATUS[x.status]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-adm-muted">لا توجد طلبات حجز مرتبطة.</p>
          )}
        </Card>
        <Card title="التقييمات" id="reviews">
          {reviews.data?.length ? (
            <ul className="divide-y divide-adm-ink/10 text-sm" data-testid="customer-reviews">
              {reviews.data.map((x) => (
                <li key={x.id} className="py-2">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span aria-label={`${x.rating} من 5`}>{"★".repeat(x.rating)}</span>
                    <span className="flex items-center gap-2 text-adm-muted"><span dir="ltr">{fmtDate(x.created_at)}</span> <Badge>{REVIEW_STATUS[x.status]}</Badge></span>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-adm-muted">{x.body}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-adm-muted">لا توجد تقييمات.</p>
          )}
          <p className="mt-3"><RowLink href="/admin/reviews">كل التقييمات</RowLink></p>
        </Card>
        <Card title="حساب بوابة العميل">
          <DL items={[["الحالة", cust.user_id ? `مرتبط${linked ? ` بـ ${linked.full_name ?? ""}` : ""}` : "غير مرتبط بحساب"]]} />
          <ActionForm action={linkCustomerUser} submitLabel={cust.user_id ? "تحديث الربط" : "ربط الحساب"} className="mt-3">
            <input type="hidden" name="id" value={cust.id} />
            <Field label="حساب العميل" hint="تظهر حسابات العملاء المسجلة فقط. اختر «بدون حساب» لإلغاء الربط.">
              <select name="user_id" defaultValue={cust.user_id ?? ""} className={inputCls}>
                <option value="">بدون حساب</option>
                {profiles.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name ?? "بدون اسم"} {p.phone ? `· ${p.phone}` : ""}
                  </option>
                ))}
              </select>
            </Field>
          </ActionForm>
        </Card>
      </div>
      {session.role === "owner" ? (
        <div className="mt-6">
          <ActionForm
            action={deleteCustomer}
            submitLabel="حذف العميل"
            kind="danger"
            confirm={{ title: "حذف هذا العميل؟", body: "لا يمكن التراجع. لن يُسمح بالحذف إن كانت لديه مناسبات أو عروض أو دفعات.", confirmLabel: "حذف نهائي" }}
          >
            <input type="hidden" name="id" value={cust.id} />
          </ActionForm>
        </div>
      ) : null}
    </>
  );
}
