import Link from "next/link";
import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, btn, Card, Field, inputCls, Notice, PageHeader } from "@/features/admin/ui";
import { isUuid } from "@/features/admin/result";
import { type IdParams, type SP } from "@/features/admin/query";
import { cms, hebronToday } from "../db";
import { CmsForm } from "../CmsForm";
import { LinkPicker } from "../fields";
import { SortableList } from "../SortableList";
import { pickOffers } from "../data";
import { visibleBadge } from "../status";
import { PAGE_TARGET_LABEL, PAGE_TARGETS } from "../targets";
import { deleteRow, saveAnnouncement, saveOrder, setVisible } from "../actions";
import { CmsLoadError, DATE_HELP, today as todayLine } from "./shared";
import { bidiDir } from "@/lib/bidi";

type Ann = {
  id: string;
  template: "bar" | "banner";
  text: string;
  link_kind: "none" | "offer" | "page";
  link_offer_id: string | null;
  link_page: string | null;
  starts_on: string | null;
  ends_on: string | null;
  is_visible: boolean;
  dismissible: boolean;
};
const ANN_COLS = "id, template, text, link_kind, link_offer_id, link_page, starts_on, ends_on, is_visible, dismissible";

function AnnPreview({ a }: { a: Pick<Ann, "template" | "text" | "dismissible"> }) {
  const banner = a.template === "banner";
  return (
    <div className={`rounded-sm ${banner ? "bg-adm-gold px-4 py-4 text-ink" : "bg-ink-2 px-4 py-2 text-on-dark"}`} data-testid="announcement-preview">
      <div className="flex items-center gap-3">
        <p className={`min-w-0 flex-1 break-words ${banner ? "text-lg font-semibold" : "text-sm"}`}>
          <bdi dir={bidiDir(a.text)}>{a.text}</bdi>
        </p>
        {a.dismissible ? <span aria-hidden="true">×</span> : null}
      </div>
    </div>
  );
}

export async function AnnouncementsPage() {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sb = await cms();
  const { data, error } = await sb.from("announcements").select(ANN_COLS).order("sort_order").order("created_at");
  if (error) return <CmsLoadError error={error} what="الإعلانات" />;
  const today = hebronToday();
  const rows = (data ?? []) as Ann[];
  return (
    <>
      <PageHeader
        title="الإعلانات"
        lead={`تظهر أعلى كل صفحات الموقع. ${todayLine(today)}`}
        actions={
          <Link href="/admin/content/announcements/new" className={btn("primary")}>
            + إعلان جديد
          </Link>
        }
      />
      {rows.length ? (
        <SortableList
          label="ترتيب الإعلانات"
          table="announcements"
          action={saveOrder}
          testId="announcements-list"
          items={rows.map((a) => {
            const v = visibleBadge(a, today);
            return {
              id: a.id,
              content: (
                <div className="space-y-2" data-testid="announcement-row">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/content/announcements/${a.id}`} className="min-w-0 flex-1 break-words font-medium underline-offset-4 hover:underline">
                      {a.text}
                    </Link>
                    <Badge tone={v.tone}>{v.label}</Badge>
                    <Badge>{a.template === "banner" ? "لافتة" : "شريط"}</Badge>
                    <ActionForm action={setVisible} submitLabel={a.is_visible ? "إخفاء" : "إظهار"} kind="ghost" inline>
                      <input type="hidden" name="table" value="announcements" />
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="value" value={a.is_visible ? "0" : "1"} />
                    </ActionForm>
                  </div>
                </div>
              ),
            };
          })}
        />
      ) : (
        <Notice>لا توجد إعلانات.</Notice>
      )}
    </>
  );
}

export async function AnnouncementEditPage({ params, searchParams }: { params: IdParams; searchParams: SP }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const { id } = await params;
  const saved = (await searchParams).saved === "1";
  const isNew = id === "new";
  if (!isNew && !isUuid(id)) return <CmsLoadError what="الإعلان" />;
  const sb = await cms();
  const [row, offers] = await Promise.all([isNew ? Promise.resolve({ data: null, error: null }) : sb.from("announcements").select(ANN_COLS).eq("id", id).maybeSingle(), pickOffers(sb)]);
  if (row.error || (!isNew && !row.data)) return <CmsLoadError error={row.error} what="الإعلان" />;
  const a = row.data as Ann | null;
  const today = hebronToday();
  return (
    <>
      <PageHeader title={a ? "تعديل إعلان" : "إعلان جديد"} back={{ href: "/admin/content/announcements", label: "الإعلانات" }} lead={a ? <Badge tone={visibleBadge(a, today).tone}>{visibleBadge(a, today).label}</Badge> : undefined} />
      {saved ? <div className="mb-4"><Notice tone="success">حُفظ الإعلان.</Notice></div> : null}
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CmsForm
            action={saveAnnouncement}
            testId="announcement-form"
            intents={[
              { intent: "draft", label: a?.is_visible ? "إخفاء" : "حفظ مخفياً", kind: "ghost" },
              { intent: "publish", label: a?.is_visible ? "حفظ (ظاهر)" : "نشر", kind: "primary" },
            ]}
          >
            {a ? <input type="hidden" name="id" value={a.id} /> : null}
            <div className="grid gap-3">
              <fieldset className="text-sm">
                <legend className="mb-1 font-medium">القالب</legend>
                <label className="me-4 inline-flex min-h-10 items-center gap-2">
                  <input type="radio" name="template" value="bar" defaultChecked={(a?.template ?? "bar") === "bar"} /> شريط رفيع
                </label>
                <label className="inline-flex min-h-10 items-center gap-2">
                  <input type="radio" name="template" value="banner" defaultChecked={a?.template === "banner"} /> لافتة كبيرة
                </label>
              </fieldset>
              <Field label="النص" hint="حتى 140 حرفاً. نص عادي.">
                <input name="text" required minLength={2} maxLength={140} defaultValue={a?.text ?? ""} className={inputCls} />
              </Field>
              <LinkPicker
                offers={offers.map((o) => ({ id: o.id, title: o.title + (o.hidden ? " (غير منشور)" : "") }))}
                pages={PAGE_TARGETS.map((k) => ({ key: k, label: PAGE_TARGET_LABEL[k] }))}
                defaults={{ kind: a?.link_kind ?? "none", offer: a?.link_offer_id ?? null, page: a?.link_page ?? null }}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="يبدأ في (اختياري)">
                  <input type="date" name="starts_on" defaultValue={a?.starts_on ?? ""} className={inputCls} />
                </Field>
                <Field label="ينتهي في (اختياري)">
                  <input type="date" name="ends_on" defaultValue={a?.ends_on ?? ""} className={inputCls} />
                </Field>
              </div>
              <p className="text-[13px] text-adm-muted">{DATE_HELP} إذا كان العرض المرتبط منتهياً يظهر الإعلان بدون رابط.</p>
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" name="dismissible" defaultChecked={a?.dismissible ?? true} /> يمكن للزائر إغلاقه
              </label>
            </div>
          </CmsForm>
        </Card>
        <div className="space-y-4">
          {a ? (
            <Card title="معاينة">
              <AnnPreview a={a} />
              <p className="mt-2 text-[13px] text-adm-muted">المعاينة بآخر نسخة محفوظة.</p>
            </Card>
          ) : null}
          {a ? (
            <Card title="حذف">
              <ActionForm action={deleteRow} submitLabel="حذف الإعلان" kind="danger" confirm={{ title: "حذف هذا الإعلان؟", confirmLabel: "حذف" }}>
                <input type="hidden" name="table" value="announcements" />
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="from" value="edit" />
              </ActionForm>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
