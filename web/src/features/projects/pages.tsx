import { CustomerChoice } from "./CustomerChoice";
import { PriceField } from "@/features/quotes/price-quote-ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_ROLES, ALL_STAFF, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, btn, Card, DL, EmptyState, Field, FilterChips, inputCls, LoadError, Notice, PageHeader, Pagination, RowLink, SearchBox } from "@/features/admin/ui";
import { cleanSearch, one, pageOf, PAGE_SIZE, pick, rangeOf, type IdParams, type SP } from "@/features/admin/query";
import { fmtDate, fmtDateTime } from "@/features/admin/format";
import { formatMinor } from "@/features/admin/money";
import { CONSENT_STATUS, DELIVERABLE_KIND, DELIVERABLE_STATUS, EQUIPMENT_STATUS } from "@/features/admin/labels";
import { loadLists, type Lists } from "@/features/options/queries";
import { currentStatusValue, optionLabel, selectOptions, statusLabel, statusSelectOptions } from "@/features/options/lists";
import { OptionSelect } from "@/features/options/OptionSelect";
import { EquipmentPicker } from "@/features/options/EquipmentPicker";
import { isUuid } from "@/features/admin/result";
import { Constants } from "@/types/database";
import { createDeliverable } from "@/features/projects/production-actions";
import { signMediaUrls } from "@/features/media/sign";
import { MediaUploader } from "./MediaUploader";
import { NewEventCoverField, PendingCoverUpload } from "./NewEventCover";
import {
  assignEquipment,
  assignStaff,
  cleanupPublic,
  createEvent,
  restoreEvent,
  removeEquipmentAssignment,
  returnEquipment,
  setConsent,
  setEventCover,
  setPublication,
  trashEvent,
  unassignStaff,
  updateEvent,
} from "./actions";

const EVENT_LIST_COLS = "id, title, event_type, event_date, city, status, publication_consent, is_published, customer_id, deleted_at, cover_media_id, status_option_id";

/** Short-lived signed thumb URLs for event covers (private images; admin/assigned staff only via RLS). */
async function coverThumbs(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  const urls = new Map<string, string>();
  if (!wanted.length) return urls;
  for (const r of await signMediaUrls({ assetIds: wanted, variant: "thumb" })) if (r.url) urls.set(r.key, r.url);
  return urls;
}

function CoverThumb({ url, size = "h-12 w-16" }: { url?: string; size?: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
    <img src={url} alt="" loading="lazy" className={`${size} shrink-0 rounded-md bg-adm-ground object-cover`} data-testid="event-cover-thumb" />
  ) : (
    <span aria-hidden className={`${size} shrink-0 rounded-md bg-adm-ground`} />
  );
}

type Price = { amount: number | null; basis: string };
const PRICE_BASIS: Record<string, string> = { contract: "حسب العقد المعتمد", quote: "حسب عرض السعر المقبول", pending: "حسب عرض سعر لم يُقبل بعد" };

/** Agreed price in shekels («1,050 شيكل»), or «غير محدد» — never an empty cell or a made-up 0. */
function PriceCell({ p }: { p?: Price }) {
  if (!p || p.amount == null) return <span className="text-adm-muted" data-testid="event-price" data-basis="none">غير محدد</span>;
  const whole = Math.floor(p.amount / 100);
  const frac = p.amount % 100;
  return (
    <span data-testid="event-price" data-basis={p.basis} title={PRICE_BASIS[p.basis]}>
      <bdi>{whole.toLocaleString("en-US")}{frac ? `.${String(frac).padStart(2, "0")}` : ""} شيكل</bdi>
      <span className="block text-[13px] text-adm-muted">{PRICE_BASIS[p.basis]}</span>
    </span>
  );
}

function EventActions({ id, title, trashed }: { id: string; title: string; trashed: boolean }) {
  return trashed ? (
    <ActionForm action={restoreEvent} submitLabel="استرجاع" kind="secondary" inline testId="event-restore">
      <input type="hidden" name="id" value={id} />
    </ActionForm>
  ) : (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/admin/events/${id}#edit`} className={btn("ghost", "!min-h-10")} data-testid="event-edit">
        تعديل
      </Link>
      <ActionForm
        action={trashEvent}
        submitLabel="حذف"
        kind="danger"
        inline
        testId="event-trash"
        confirm={{
          title: `حذف المناسبة «${title}»؟`,
          body: "تنتقل إلى سلة المحذوفات ويمكن استرجاعها. لا تُحذف الصور أو الفيديوهات أو السجلات المالية، لكنها تختفي من الموقع العام.",
          confirmLabel: "نقل إلى سلة المحذوفات",
        }}
      >
        <input type="hidden" name="id" value={id} />
      </ActionForm>
    </div>
  );
}

export async function EventsList({ searchParams }: { searchParams: SP }) {
  const session = await guard(ALL_STAFF);
  if (!session) return <Forbidden />;
  const isAdmin = session.role !== "staff";
  const sp = await searchParams;
  const trash = isAdmin && one(sp.view) === "trash";
  const status = pick(one(sp.status), Constants.public.Enums.event_status);
  const q = cleanSearch(one(sp.q));
  const page = pageOf(sp.page);
  const sb = await createClient();
  let query = sb.from("events").select(EVENT_LIST_COLS, { count: "exact" }).order("event_date", { ascending: false, nullsFirst: false });
  query = trash ? query.not("deleted_at", "is", null) : query.is("deleted_at", null);
  if (status) query = query.eq("status", status);
  if (q) query = query.or(`title.ilike.*${q}*,city.ilike.*${q}*,venue.ilike.*${q}*`);
  const { data, count, error } = await query.range(...rangeOf(page));
  const lists = await loadLists();
  const covers = await coverThumbs((data ?? []).map((e) => e.cover_media_id));
  // Prices: admin-only RPC (server-enforced); staff never receive financial data.
  const prices = new Map<string, Price>();
  if (isAdmin && data?.length) {
    const r = await sb.rpc("admin_event_prices", { p_ids: data.map((e) => e.id) });
    for (const x of r.data ?? []) prices.set(x.event_id, { amount: x.amount, basis: x.basis });
    // No contract/accepted quote yet: show the price entered when the event was created (a draft/sent quote).
    const pending = data.filter((e) => prices.get(e.id)?.amount == null).map((e) => e.id);
    if (pending.length) {
      const dq = await sb
        .from("quotes")
        .select("event_id, total")
        .in("event_id", pending)
        .in("status", ["draft", "sent"])
        .gt("total", 0)
        .order("created_at", { ascending: false });
      for (const x of dq.data ?? []) if (x.event_id && prices.get(x.event_id)?.amount == null) prices.set(x.event_id, { amount: x.total, basis: "pending" });
    }
  }
  const params = { status: status ?? "", q, ...(trash ? { view: "trash" } : {}) };
  const filtered = Boolean(status || q);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={trash ? "سلة المحذوفات — المناسبات" : session.role === "staff" ? "مناسباتي" : "المناسبات"}
        lead={
          session.role === "staff"
            ? "المناسبات المسندة لك فقط. ترفع صورها من صفحة كل مناسبة."
            : trash
              ? "المناسبات المحذوفة مع كل صورها وفيديوهاتها وسجلاتها المالية. «استرجاع» يعيدها كما كانت."
              : "الأعراس والسهرات والخطوبات المحجوزة."
        }
        back={trash ? { href: "/admin/events", label: "المناسبات" } : undefined}
        actions={
          isAdmin && !trash ? (
            <>
              <Link className={btn("ghost")} href="/admin/events?view=trash" data-testid="events-trash-link">سلة المحذوفات</Link>
              <Link className={btn("primary")} href="/admin/events/new">+ مناسبة جديدة</Link>
            </>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[220px] flex-[1_1_220px]">
          <SearchBox base="/admin/events" q={q} params={params} placeholder="ابحث بالعنوان أو المدينة أو المكان" />
        </div>
        <FilterChips
          base="/admin/events"
          param="status"
          current={status ?? ""}
          params={params}
          options={Constants.public.Enums.event_status.map((s) => ({ value: s, label: statusLabel(lists.event_status, { status: s }) }))}
        />
      </div>
      {error ? (
        <LoadError what="المناسبات" />
      ) : (
        <>
          <div className="overflow-hidden rounded-adm-card border border-adm-ink/6 bg-adm-card shadow-adm-card">
            {data?.length ? (
              <ul aria-label="قائمة المناسبات" data-testid="events-list">
                {data.map((e, i) => (
                  <li
                    key={e.id}
                    data-testid="event-row"
                    data-event-id={e.id}
                    className={`flex flex-wrap items-center gap-x-3.5 gap-y-2 px-5 py-3.5 transition-colors hover:bg-[#fbf7ee] ${i ? "border-t border-adm-ink/6" : ""}`}
                  >
                    <CoverThumb url={e.cover_media_id ? covers.get(e.cover_media_id) : undefined} />
                    <Link href={`/admin/events/${e.id}`} className="min-w-0 flex-[1_1_180px] text-adm-ink no-underline">
                      <span className="block font-medium">{e.title}</span>
                      <span className="block text-sm text-adm-muted">
                        {[optionLabel(lists.event_type, e.event_type), e.event_date ? fmtDate(e.event_date) : null, e.city].filter(Boolean).join(" · ")}
                      </span>
                    </Link>
                    <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Badge>{statusLabel(lists.event_status, e)}</Badge>
                      {e.is_published ? <Badge tone="success">منشورة</Badge> : <Badge>{CONSENT_STATUS[e.publication_consent]}</Badge>}
                    </span>
                    {isAdmin ? (
                      <>
                        <span className="w-full shrink-0 text-sm sm:w-36">
                          <PriceCell p={prices.get(e.id)} />
                        </span>
                        <span className="shrink-0">
                          <EventActions id={e.id} title={e.title} trashed={trash} />
                        </span>
                      </>
                    ) : (
                      <Link href={`/admin/events/${e.id}`} className={btn("ghost", "!min-h-10")}>
                        فتح
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={filtered ? "لا توجد نتائج مطابقة" : trash ? "سلة المحذوفات فارغة" : "لا توجد مناسبات بعد"}
                body={filtered ? "غيّر البحث أو التصفية." : trash ? undefined : isAdmin ? "ابدأ بإضافة أول مناسبة." : "لم تُسند لك مناسبات بعد."}
                action={
                  !filtered && !trash && isAdmin ? (
                    <Link href="/admin/events/new" className={btn("ghost")}>
                      + مناسبة جديدة
                    </Link>
                  ) : null
                }
              />
            )}
          </div>
          <Pagination base="/admin/events" page={page} total={count ?? 0} size={PAGE_SIZE} params={params} />
        </>
      )}
    </div>
  );
}

const COVER_CHOICES = 48;

type EventRow = {
  title: string;
  event_type: string | null;
  event_date: string | null;
  venue: string | null;
  city: string | null;
  status: (typeof Constants.public.Enums.event_status)[number];
  status_option_id?: string | null;
  public_slug: string | null;
  seo_title: string | null;
  seo_description: string | null;
  highlight: string | null;
  coverage_notes: string | null;
};

/** «النوع» / «المدينة» / «الحالة» / «المعدات» come from the editable lists (migration 0062). Admins get «+ إضافة …». */
function EventFields({ e, notes, withPrice, lists, canAdd }: { e?: EventRow; notes?: { production_note: string | null; equipment_note: string | null } | null; withPrice?: boolean; lists: Lists; canAdd: boolean }) {
  const status = e?.status ? { status: e.status, status_option_id: e.status_option_id ?? null } : undefined;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="العنوان" className="sm:col-span-2"><input name="title" required maxLength={200} defaultValue={e?.title} className={inputCls} /></Field>
        {withPrice ? <PriceField /> : null}
        <OptionSelect name="event_type" label="النوع" listKey="event_type" options={selectOptions(lists.event_type, e?.event_type)} defaultValue={e?.event_type ?? "wedding"} canAdd={canAdd} testId="event-type-select" />
        <Field label="التاريخ"><input name="event_date" type="date" defaultValue={e?.event_date ?? ""} className={inputCls} /></Field>
        <Field label="المكان"><input name="venue" maxLength={200} defaultValue={e?.venue ?? ""} className={inputCls} /></Field>
        <OptionSelect name="city" label="المدينة" listKey="city" options={selectOptions(lists.city, e?.city)} defaultValue={e?.city ?? ""} allowEmpty canAdd={canAdd} testId="event-city-select" />
        <OptionSelect name="status" label="الحالة" listKey="event_status" options={statusSelectOptions(lists.event_status, status)} defaultValue={status ? currentStatusValue(status) : "planned"} canAdd={canAdd} testId="event-status-select" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ملاحظة إنتاج (داخلية)"><textarea name="production_note" rows={3} maxLength={5000} defaultValue={notes?.production_note ?? ""} className={inputCls} /></Field>
        <EquipmentPicker name="equipment_note" items={selectOptions(lists.equipment).map((o) => o.label)} current={notes?.equipment_note ?? null} canAdd={canAdd} />
      </div>
    </>
  );
}

export async function EventNew({ searchParams }: { searchParams: SP }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sp = await searchParams;
  const preset = one(sp.customer);
  // «+ مناسبة في هذا اليوم» from the calendar passes the day.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.date)) ? one(sp.date) : "";
  const sb = await createClient();
  const { data: customers } = await sb.from("customers").select("id, full_name, phone").order("created_at", { ascending: false }).limit(300);
  return (
    <>
      <PageHeader title="مناسبة جديدة" back={{ href: "/admin/events", label: "المناسبات" }} />
      <Card>
        <ActionForm action={createEvent} submitLabel="إنشاء المناسبة" kind="primary">
          <CustomerChoice customers={customers ?? []} preset={isUuid(preset) ? preset : ""} />
          <EventFields e={date ? ({ event_date: date } as EventRow) : undefined} withPrice lists={await loadLists()} canAdd />
          <NewEventCoverField />
        </ActionForm>
      </Card>
    </>
  );
}

export async function EventDetail({ params }: { params: IdParams }) {
  const session = await guard(ALL_STAFF);
  if (!session) return <Forbidden />;
  const isAdmin = session.role !== "staff";
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sb = await createClient();
  const evRes = await sb
    .from("events")
    .select("id, customer_id, booking_request_id, title, event_type, event_date, venue, city, status, public_slug, publication_consent, consent_at, is_published, featured, featured_order, seo_title, seo_description, highlight, coverage_notes, deleted_at, cover_media_id, status_option_id")
    .eq("id", id)
    .maybeSingle();
  if (evRes.error) return <LoadError what="المناسبة" />;
  if (!evRes.data) notFound();
  const ev = evRes.data;
  const lists = await loadLists();

  const [notes, customer, assigns, staff, eqAssigns, equipment, deliverables, mediaCount, publicLeft, fin, images] = await Promise.all([
    sb.from("event_internal_notes").select("production_note, equipment_note").eq("event_id", id).maybeSingle(),
    sb.from("customers").select("id, full_name, phone").eq("id", ev.customer_id).maybeSingle(),
    sb.from("event_staff_assignments").select("id, role_label, override_reason, staff_members(id, full_name)").eq("event_id", id),
    isAdmin ? sb.from("staff_members").select("id, full_name, specialty").eq("active", true).order("full_name") : Promise.resolve({ data: [] as { id: string; full_name: string; specialty: string | null }[] }),
    sb.from("equipment_assignments").select("id, out_at, returned_at, equipment(id, name, serial)").eq("event_id", id).order("out_at", { ascending: false }),
    isAdmin ? sb.from("equipment").select("id, name, serial, status").neq("status", "retired").order("name") : Promise.resolve({ data: [] as { id: string; name: string; serial: string | null; status: "available" }[] }),
    sb.from("deliverables").select("id, kind, title, status, due_at").eq("event_id", id).order("created_at"),
    sb.from("media_assets").select("id", { count: "exact", head: true }).eq("event_id", id).eq("bucket", "private-media"),
    sb.from("media_assets").select("id", { count: "exact", head: true }).eq("event_id", id).eq("bucket", "public-media"),
    isAdmin ? sb.rpc("event_financials", { p_event_id: id }) : Promise.resolve({ data: null }),
    isAdmin
      ? sb
          .from("media_assets")
          .select("id, variants")
          .eq("event_id", id)
          .eq("bucket", "private-media")
          .eq("kind", "image")
          .eq("upload_status", "ready")
          .order("created_at", { ascending: false })
          .limit(COVER_CHOICES)
      : Promise.resolve({ data: [] as { id: string; variants: unknown }[] }),
  ]);
  const choices = (images.data ?? []).filter((a) => !!(a.variants as Record<string, unknown> | null)?.thumb);
  const thumbs = await coverThumbs([ev.cover_media_id, ...choices.map((a) => a.id)]);
  const coverUrl = ev.cover_media_id ? thumbs.get(ev.cover_media_id) : undefined;
  const isPublic = ev.is_published && ev.publication_consent === "granted";
  const consentOk = ev.publication_consent === "granted";
  const f = fin.data?.[0];

  return (
    <>
      <PageHeader
        title={ev.title}
        lead={<>{optionLabel(lists.event_type, ev.event_type)} · {fmtDate(ev.event_date)} · {customer.data?.full_name ?? ""}</>}
        back={{ href: "/admin/events", label: "المناسبات" }}
        actions={
          <>
            <Badge>{statusLabel(lists.event_status, ev)}</Badge>
            {isPublic ? <Badge tone="success">منشورة</Badge> : null}
            <Link className={btn("primary")} href={`/admin/events/${id}/media`}>الوسائط ({mediaCount.count ?? 0})</Link>
          </>
        }
      />
      {ev.deleted_at ? (
        <div className="mb-4" data-testid="event-trashed">
          <Notice tone="danger">
            هذه المناسبة في سلة المحذوفات منذ {fmtDateTime(ev.deleted_at)}. لا تظهر في الموقع العام، وصورها وفيديوهاتها وسجلاتها المالية محفوظة.
            {isAdmin ? (
              <ActionForm action={restoreEvent} submitLabel="استرجاع المناسبة" kind="primary" inline className="mt-2" testId="event-restore">
                <input type="hidden" name="id" value={id} />
              </ActionForm>
            ) : null}
          </Notice>
        </div>
      ) : null}
      {!isPublic && (publicLeft.count ?? 0) > 0 && isAdmin ? (
        <div className="mb-4">
          <Notice tone="danger">
            توجد {publicLeft.count} نسخة عامة من صور هذه المناسبة رغم أنها غير منشورة (مثلاً بعد سحب العميل لموافقته). يجب إزالتها.
            <ActionForm action={cleanupPublic} submitLabel="إزالة النسخ العامة الآن" kind="danger" inline className="mt-2">
              <input type="hidden" name="id" value={id} />
            </ActionForm>
          </Notice>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          {isAdmin ? (
            <Card title="صورة الغلاف" id="cover">
              <PendingCoverUpload eventId={id} />
              <div className="mb-3 flex items-center gap-3">
                <CoverThumb url={coverUrl} size="h-24 w-32" />
                <p className="text-sm text-adm-muted">
                  {ev.cover_media_id
                    ? "غلاف هذه المناسبة في لوحة التحكم فقط. لا يظهر في الموقع العام، ولا يغيّر غلاف أي ألبوم."
                    : "لم تُختر صورة غلاف بعد. اختر من صور المناسبة أو ارفع صورة جديدة."}
                </p>
              </div>
              {choices.length ? (
                <ActionForm action={setEventCover} submitLabel="حفظ صورة الغلاف" testId="event-cover-form">
                  <input type="hidden" name="id" value={id} />
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">اختر من صور المناسبة</legend>
                    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {choices.map((a, i) => (
                        <li key={a.id}>
                          <label className="block cursor-pointer rounded-md border border-adm-ink/10 p-1 has-[:checked]:border-adm-gold has-[:checked]:ring-2 has-[:checked]:ring-adm-gold has-[:focus-visible]:outline has-[:focus-visible]:outline-2">
                            <input
                              type="radio"
                              name="cover_media_id"
                              value={a.id}
                              required
                              defaultChecked={a.id === ev.cover_media_id}
                              className="sr-only"
                              aria-label={`صورة ${i + 1}`}
                            />
                            <CoverThumb url={thumbs.get(a.id)} size="aspect-[4/3] w-full" />
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                </ActionForm>
              ) : null}
              {ev.cover_media_id ? (
                <ActionForm action={setEventCover} submitLabel="إزالة الغلاف" kind="ghost" inline className="mt-2" testId="event-cover-remove">
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="cover_media_id" value="" />
                </ActionForm>
              ) : null}
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium">رفع صورة جديدة</summary>
                <p className="my-2 text-sm text-adm-muted">تُضاف الصورة إلى وسائط المناسبة (خاصة)، ثم تظهر هنا لتختارها غلافاً.</p>
                <MediaUploader eventId={id} />
              </details>
            </Card>
          ) : null}
          <Card title="بيانات المناسبة" id="edit">
            {isAdmin ? (
              <ActionForm action={updateEvent} submitLabel="حفظ التغييرات" testId="event-form">
                <input type="hidden" name="id" value={id} />
                <EventFields e={ev} notes={notes.data} lists={lists} canAdd />
              </ActionForm>
            ) : (
              <DL
                items={[
                  ["المكان", [ev.venue, ev.city].filter(Boolean).join(" · ") || "—"],
                  ["ملاحظة إنتاج", notes.data?.production_note ?? "—"],
                  ["ملاحظة معدات", notes.data?.equipment_note ?? "—"],
                ]}
              />
            )}
          </Card>
          <Card title="التسليمات">
            {deliverables.data?.length ? (
              <ul className="mb-3 divide-y divide-adm-ink/10 text-sm">
                {deliverables.data.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <RowLink href={`/admin/production/${d.id}`}>{d.title}</RowLink>
                    <span className="flex items-center gap-2 text-adm-muted">
                      {DELIVERABLE_KIND[d.kind]} · {fmtDate(d.due_at)} <Badge>{DELIVERABLE_STATUS[d.status]}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-sm text-adm-muted">لا توجد تسليمات بعد.</p>
            )}
            <ActionForm action={createDeliverable} submitLabel="إضافة تسليم" resetOnSuccess>
              <input type="hidden" name="event_id" value={id} />
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="العنوان"><input name="title" required maxLength={200} className={inputCls} /></Field>
                <Field label="النوع">
                  <select name="kind" className={inputCls}>
                    {Constants.public.Enums.deliverable_kind.map((k) => (
                      <option key={k} value={k}>{DELIVERABLE_KIND[k]}</option>
                    ))}
                  </select>
                </Field>
                <Field label="موعد التسليم"><input name="due_at" type="date" className={inputCls} /></Field>
              </div>
            </ActionForm>
          </Card>
        </div>

        <div className="space-y-4">
          {isAdmin ? (
            <Card title="الموافقة والنشر" id="publication">
              <DL
                items={[
                  ["موافقة العميل", <Badge key="c" tone={consentOk ? "success" : "neutral"}>{CONSENT_STATUS[ev.publication_consent]}</Badge>],
                  ["آخر تغيير", fmtDateTime(ev.consent_at)],
                  ["الرابط العام", ev.public_slug ? <span key="s" dir="ltr">/work/{ev.public_slug}</span> : "يُنشأ تلقائياً عند النشر"],
                ]}
              />
              <ActionForm action={setConsent} submitLabel="تحديث الموافقة" className="mt-3" testId="consent-form">
                <input type="hidden" name="id" value={id} />
                <Field label="حالة الموافقة" hint="سجّل الموافقة فقط إن حصلت عليها من العميل فعلاً. سحبها يوقف النشر ويزيل النسخ العامة.">
                  <select name="consent" defaultValue={ev.publication_consent} className={inputCls} data-testid="consent-select">
                    {Constants.public.Enums.consent_status.map((s) => (
                      <option key={s} value={s}>{CONSENT_STATUS[s]}</option>
                    ))}
                  </select>
                </Field>
              </ActionForm>
              <hr className="my-4 border-adm-ink/10" />
              {!consentOk ? (
                <p className="mb-2 text-sm text-adm-danger-text" data-testid="publish-blocked">
                  النشر غير متاح: لم يمنح العميل موافقته على نشر هذه المناسبة.
                </p>
              ) : null}
              {ev.is_published ? (
                <ActionForm
                  action={setPublication}
                  submitLabel="إيقاف النشر"
                  kind="danger"
                  confirm={{ title: "إيقاف نشر المناسبة؟", body: "ستختفي من صفحة الأعمال وتُحذف النسخ العامة من صورها." }}
                >
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="publish" value="0" />
                </ActionForm>
              ) : null}
              <ActionForm
                action={setPublication}
                submitLabel={ev.is_published ? "تحديث الإبراز" : "نشر في صفحة الأعمال"}
                kind="primary"
                disabled={!consentOk}
                testId="publish-form"
                className="mt-3"
              >
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="publish" value="1" />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="featured" defaultChecked={ev.featured} /> إبراز في الصفحة الرئيسية
                </label>
                <Field label="ترتيب الإبراز"><input name="featured_order" type="number" min={0} max={10000} defaultValue={ev.featured_order ?? ""} className={inputCls} /></Field>
              </ActionForm>
            </Card>
          ) : null}

          <Card title="الطاقم">
            <ul className="mb-3 space-y-2 text-sm">
              {assigns.data?.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {a.staff_members?.full_name ?? "—"} {a.role_label ? <span className="text-adm-muted">· {a.role_label}</span> : null}
                    {a.override_reason ? <span className="block text-[13px] text-adm-danger-text">حجز مزدوج: {a.override_reason}</span> : null}
                  </span>
                  {isAdmin ? (
                    <ActionForm action={unassignStaff} submitLabel="إزالة" kind="ghost" inline confirm={{ title: "إزالة من طاقم المناسبة؟" }}>
                      <input type="hidden" name="id" value={a.id} />
                    </ActionForm>
                  ) : null}
                </li>
              ))}
              {!assigns.data?.length ? <li className="text-adm-muted">لا أحد مكلّف بعد.</li> : null}
            </ul>
            {isAdmin ? (
              <ActionForm action={assignStaff} submitLabel="تكليف" resetOnSuccess testId="assign-staff">
                <input type="hidden" name="event_id" value={id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="الشخص">
                    <select name="staff_id" required className={inputCls}>
                      {staff.data?.map((s) => (
                        <option key={s.id} value={s.id}>{s.full_name}{s.specialty ? ` · ${s.specialty}` : ""}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="الدور"><input name="role_label" maxLength={80} placeholder="مصوّر، مونتاج…" className={inputCls} /></Field>
                </div>
                <Field label="سبب تجاوز التعارض (فقط عند الحجز المزدوج المقصود)">
                  <input name="override_reason" maxLength={500} className={inputCls} />
                </Field>
              </ActionForm>
            ) : null}
          </Card>

          <Card title="المعدات">
            <ul className="mb-3 space-y-2 text-sm">
              {eqAssigns.data?.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {a.equipment?.name ?? "—"}
                    <span className="block text-[13px] text-adm-muted">
                      {fmtDateTime(a.out_at)} ← {a.returned_at ? fmtDateTime(a.returned_at) : "لم تُرجع"}
                    </span>
                  </span>
                  {isAdmin ? (
                    <span className="flex gap-2">
                      {!a.returned_at ? (
                        <ActionForm action={returnEquipment} submitLabel="تسجيل الإرجاع" kind="ghost" inline>
                          <input type="hidden" name="id" value={a.id} />
                        </ActionForm>
                      ) : null}
                      <ActionForm action={removeEquipmentAssignment} submitLabel="حذف" kind="ghost" inline confirm={{ title: "حذف سجل التسليم هذا؟" }}>
                        <input type="hidden" name="id" value={a.id} />
                      </ActionForm>
                    </span>
                  ) : null}
                </li>
              ))}
              {!eqAssigns.data?.length ? <li className="text-adm-muted">لا معدات مسجّلة.</li> : null}
            </ul>
            {isAdmin ? (
              <ActionForm action={assignEquipment} submitLabel="تسليم معدّة" resetOnSuccess>
                <input type="hidden" name="event_id" value={id} />
                <Field label="المعدّة">
                  <select name="equipment_id" required className={inputCls}>
                    {equipment.data?.map((q) => (
                      <option key={q.id} value={q.id}>{q.name}{q.serial ? ` (${q.serial})` : ""} · {EQUIPMENT_STATUS[q.status]}</option>
                    ))}
                  </select>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="الاستلام"><input name="out_at" type="datetime-local" required defaultValue={ev.event_date ? `${ev.event_date}T08:00` : ""} className={inputCls} /></Field>
                  <Field label="الإرجاع (اختياري)"><input name="returned_at" type="datetime-local" className={inputCls} /></Field>
                </div>
              </ActionForm>
            ) : null}
          </Card>

          {isAdmin && f ? (
            <Card title="الملخص المالي">
              <DL
                items={[
                  ["المتعاقد عليه", formatMinor(f.contracted)],
                  ["المدفوع", formatMinor(f.paid)],
                  ["المسترد", formatMinor(f.refunded)],
                  ["المصاريف", formatMinor(f.expenses)],
                  ["الرصيد المتبقي", <strong key="b" className={f.balance > 0 ? "text-adm-danger-text" : ""}>{formatMinor(f.balance)}</strong>],
                ]}
              />
            </Card>
          ) : null}
          {isAdmin && !ev.deleted_at ? (
            <ActionForm
              action={trashEvent}
              submitLabel="حذف المناسبة"
              kind="danger"
              testId="event-trash"
              confirm={{
                title: `حذف المناسبة «${ev.title}»؟`,
                body: "تنتقل إلى سلة المحذوفات ويمكن استرجاعها. لا تُحذف الصور أو الفيديوهات أو السجلات المالية، لكنها تختفي من الموقع العام.",
                confirmLabel: "نقل إلى سلة المحذوفات",
              }}
            >
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="from" value="detail" />
            </ActionForm>
          ) : null}
        </div>
      </div>
    </>
  );
}
