import { allRowsResult } from "@/lib/supabase/all-rows";
import { photoErrorText } from "./photo-errors";
import { LONG_TEXT } from "@/lib/text-limits";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, btn, Card, EmptyState, Field, FilterChips, inputCls, LoadError, Notice, PageHeader, SearchBox, Segmented } from "@/features/admin/ui";
import { StatusPill } from "@/features/admin/StatusPill";
import { IconArchive, IconCheck, IconFolder, IconGear, IconImage, IconPlus, IconTrash } from "@/features/admin/icons";
import { isUuid } from "@/features/admin/result";
import { one, pick, type IdParams, type SP } from "@/features/admin/query";
import { AlbumGallery } from "@/components/media/gallery/AlbumGallery";
import { AlbumUploader } from "./AlbumUploader";
import { PublishGate } from "./PublishGate";
import { NewAlbumForm } from "./NewAlbumForm";
import { AlbumAutoFill } from "./AlbumAutoFill";
import { PhotoReorder } from "./PhotoReorder";
import { albumStore } from "@/lib/album-storage";
import { dateAr } from "@/features/portal/format";
import {
  createCategory,
  deleteCategory,
  purgeAlbum,
  restorePhoto,
  retryAlbumVariants,
  setAlbumCover,
  setAlbumPublished,
  setAlbumState,
  setPhotoPublished,
  trashPhoto,
  updateAlbum,
  updateCategory,
  photoTakenTimes,
} from "./actions";
import { likelyEventDate } from "./exif-date";
import { bidiDir } from "@/lib/bidi";
import { AutoSlug } from "./AutoSlug";
import { AltField, BulkAltProvider } from "./BulkAlt";
import { PhotoViews } from "./PhotoViews";

type Album = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  event_date: string | null;
  source_label: string | null;
  source_url: string | null;
  rights_note: string | null;
  cover_photo_id: string | null;
  sort_order: number;
  is_published: boolean;
  published_at: string | null;
  category_id: string | null;
  archived_at: string | null;
  deleted_at: string | null;
};
type Category = { id: string; slug: string; title: string; sort_order: number; is_published: boolean };
type Photo = {
  id: string;
  storage_path_original: string;
  variants: Record<string, string> | null;
  storage_provider?: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  alt_text: string | null;
  sort_order: number;
  is_published: boolean;
  upload_status: "uploading" | "pending" | "processing" | "ready" | "failed";
  last_error: string | null;
  attempts: number | null;
  deleted_at: string | null;
};
const ALBUM_COLS =
  "id, slug, title, description, event_date, source_label, source_url, rights_note, cover_photo_id, sort_order, is_published, published_at, category_id, archived_at, deleted_at";
const PHOTO_COLS = "id, storage_path_original, storage_provider, variants, width, height, bytes, alt_text, sort_order, is_published, upload_status, last_error, attempts, deleted_at";
// Generated DB types may lag the CMS migration: read through an untyped client.
const db = async () => (await createClient()) as unknown as SupabaseClient;

const STATUS_LABEL: Record<Photo["upload_status"], string> = { uploading: "جارٍ الرفع", pending: "جارٍ التجهيز", processing: "جارٍ التجهيز", ready: "جاهز", failed: "فشل" };

function albumState(a: Album) {
  if (a.deleted_at) return <Badge tone="danger">في سلة المحذوفات</Badge>;
  if (a.archived_at) return <Badge>مؤرشف</Badge>;
  return a.is_published ? <Badge tone="success">منشور</Badge> : <Badge>مسودة</Badge>;
}

function AlbumFields({ a, categories, suggestedDate }: { a?: Album; categories: Category[]; suggestedDate?: string | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="العنوان">
        <input name="title" required minLength={2} maxLength={160} defaultValue={a?.title ?? ""} className={inputCls} />
      </Field>
      <AutoSlug
        label="المعرّف في الرابط (slug)"
        hint="أحرف إنجليزية صغيرة وأرقام و -."
        defaultValue={a?.slug}
        pattern="[a-z0-9][a-z0-9\-]{1,79}"
        maxLength={80}
        testId="album-slug"
      />
      <Field label="التصنيف">
        <select name="category_id" defaultValue={a?.category_id ?? ""} className={inputCls} data-testid="album-category">
          <option value="">بلا تصنيف</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
              {c.is_published ? "" : " (مخفي)"}
            </option>
          ))}
        </select>
      </Field>
      <Field label="تاريخ المناسبة (أي تاريخ؛ إذا تُرك فارغًا يظهر تاريخ النشر)">
        <input name="event_date" type="date" defaultValue={a?.event_date ?? ""} className={inputCls} />
        {suggestedDate && suggestedDate !== a?.event_date ? (
          <span className="mt-1 block text-[13px] text-adm-muted" data-testid="album-suggested-date">
            حسب وقت التصوير في الصور: <span dir="ltr">{suggestedDate}</span>
          </span>
        ) : null}
      </Field>
      <Field label="الوصف (اختياري)" className="sm:col-span-2">
        <textarea name="description" rows={3} maxLength={LONG_TEXT} defaultValue={a?.description ?? ""} className={inputCls} />
      </Field>
      <p className="text-[13px] text-adm-muted sm:col-span-2" data-testid="album-dates-note">
        تاريخ المناسبة اختياري ويقبل أي يوم (ماضٍ أو قادم)، ويظهر للزوار فقط إذا عبّأته. ترتيب الألبومات في الموقع حسب تاريخ النشر:
        يُسجَّل تلقائياً أول مرة تنشر فيها الألبوم، والألبوم الأحدث نشراً يظهر أولاً. تعديل الألبوم أو إضافة صور له لا يغيّر مكانه.
        {a?.published_at ? ` نُشر أول مرة: ${dateAr(a.published_at)}.` : ""}
      </p>
      <Field label="اسم المصدر (يظهر للعامة)" hint={a ? "مثال: فيسبوك — ستوديو وتسجيلات السلطان" : "يُعبّأ تلقائياً من رابط المصدر، ويمكنك تعديله."}>
        <input name="source_label" maxLength={120} defaultValue={a?.source_label ?? ""} className={inputCls} />
      </Field>
      {a ? null : <AlbumAutoFill categories={categories.map((c) => ({ id: c.id, title: c.title }))} />}
      <Field label="رابط المصدر (يظهر للعامة)" hint="https://www.facebook.com/…" className="sm:col-span-2">
        <input name="source_url" type="url" maxLength={500} dir="ltr" defaultValue={a?.source_url ?? ""} className={inputCls} />
      </Field>
      <Field label="ملاحظة الحقوق والموافقة (للإدارة فقط)" hint="من صاحب الصور ومن وافق على النشر ومتى." className="sm:col-span-2">
        <textarea name="rights_note" rows={2} maxLength={2000} defaultValue={a?.rights_note ?? ""} className={inputCls} />
      </Field>
    </div>
  );
}

const VIEWS = ["active", "categories", "archived", "trash"] as const;
const VIEW_LABEL: Record<(typeof VIEWS)[number], string> = { active: "الألبومات", categories: "التصنيفات", archived: "الأرشيف", trash: "سلة المحذوفات" };
const VIEW_ICON: Record<(typeof VIEWS)[number], React.ReactNode> = { active: <IconImage />, categories: <IconFolder />, archived: <IconArchive />, trash: <IconTrash /> };

function CategoriesCard({ categories }: { categories: Category[] }) {
  return (
    <Card title="تصنيفات الألبومات" className="!rounded-2xl">
      <div className="space-y-3" data-testid="album-categories">
        {categories.length ? (
          categories.map((c) => (
            <div key={c.id} className="flex flex-wrap items-end gap-2 rounded-md border border-adm-ink/10 p-2" data-testid="album-category-row" data-slug={c.slug}>
              <ActionForm action={updateCategory} submitLabel="حفظ" kind="ghost" className="flex-1">
                <input type="hidden" name="id" value={c.id} />
                <div className="grid items-end gap-2 sm:grid-cols-4">
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">عنوان التصنيف</span>
                    <input name="title" required minLength={2} maxLength={80} defaultValue={c.title} className={`${inputCls} w-full`} />
                  </label>
                  <AutoSlug label="المعرّف في الرابط" hint="أحرف إنجليزية صغيرة وأرقام و -." defaultValue={c.slug} pattern="[a-z0-9][a-z0-9\-]{1,59}" maxLength={60} />
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">الترتيب</span>
                    <input name="sort_order" type="number" defaultValue={c.sort_order} className={`${inputCls} w-full`} />
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" name="is_published" defaultChecked={c.is_published} className="size-5" /> ظاهر للزوار
                  </label>
                </div>
              </ActionForm>
              <ActionForm
                action={deleteCategory}
                submitLabel="حذف"
                kind="danger"
                inline
                confirm={{ title: `حذف التصنيف «${c.title}»؟`, body: "تبقى الألبومات كما هي لكن بلا تصنيف.", confirmLabel: "حذف" }}
              >
                <input type="hidden" name="id" value={c.id} />
              </ActionForm>
            </div>
          ))
        ) : (
          <Notice>لا توجد تصنيفات بعد.</Notice>
        )}
        <ActionForm action={createCategory} submitLabel="إضافة تصنيف" kind="primary" resetOnSuccess testId="album-category-create">
          <p className="text-sm font-semibold">تصنيف جديد</p>
          <div className="grid items-end gap-2 sm:grid-cols-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">عنوان التصنيف</span>
              <input name="title" required minLength={2} maxLength={80} placeholder="مثال: أعراس" className={`${inputCls} w-full`} />
            </label>
            <AutoSlug label="المعرّف في الرابط" hint="أحرف إنجليزية صغيرة وأرقام و -." pattern="[a-z0-9][a-z0-9\-]{1,59}" maxLength={60} testId="album-category-slug" />
            <label className="block text-sm">
              <span className="mb-1 block font-medium">الترتيب</span>
              <input name="sort_order" type="number" defaultValue={100} className={`${inputCls} w-full`} />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="is_published" defaultChecked className="size-5" /> ظاهر للزوار
            </label>
          </div>
        </ActionForm>
      </div>
    </Card>
  );
}

function AlbumsTabs({ view }: { view: (typeof VIEWS)[number] }) {
  return (
    <Segmented
      label="أقسام الألبومات"
      current={view}
      tabs={VIEWS.map((v) => ({ key: v, href: v === "active" ? "/admin/albums" : `/admin/albums?view=${v}`, label: VIEW_LABEL[v], icon: VIEW_ICON[v] }))}
    />
  );
}

const NEW_ALBUM = (
  <Link href="/admin/albums/new" className={btn("primary", "px-6 text-base")} data-testid="album-new-link">
    <IconPlus /> ألبوم جديد
  </Link>
);

export async function AlbumsPage({ searchParams }: { searchParams: SP }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sp = await searchParams;
  const view = pick(one(sp.view), VIEWS) ?? "active";
  const status = pick(one(sp.status), ["published", "draft"] as const) ?? "";
  const search = one(sp.q).trim();
  const sb = await db();
  const header = (
    <PageHeader
      title="ألبومات الموقع"
      lead="ألبومات الصور المنشورة على الموقع"
      actions={NEW_ALBUM}
    />
  );
  if (view === "categories") {
    const cats = await sb.from("album_categories").select("id, slug, title, sort_order, is_published").order("sort_order").order("title");
    if (cats.error) return <LoadError what="التصنيفات" />;
    return (
      <>
        {header}
        <AlbumsTabs view={view} />
        <CategoriesCard categories={(cats.data ?? []) as Category[]} />
      </>
    );
  }
  // Same order as the public list (migration 0026): newest published first; drafts by creation time.
  let q = sb.from("photo_albums").select(ALBUM_COLS).order("listed_at", { ascending: false }).order("id", { ascending: false });
  q = view === "trash" ? q.not("deleted_at", "is", null) : view === "archived" ? q.is("deleted_at", null).not("archived_at", "is", null) : q.is("deleted_at", null).is("archived_at", null);
  const [{ data, error }, photos, cats] = await Promise.all([
    q,
    // One grouped query (migration 0052) instead of reading every photo row through RLS.
    sb.rpc("admin_album_photo_counts"),
    sb.from("album_categories").select("id, slug, title, sort_order, is_published").order("sort_order").order("title"),
  ]);
  if (error) return <LoadError what="الألبومات" />;
  const all = (data ?? []) as Album[];
  const needle = search.toLocaleLowerCase("ar");
  const rows = all.filter(
    (a) =>
      (!status || (status === "published" ? a.is_published : !a.is_published)) &&
      (!needle || `${a.title} ${a.slug}`.toLocaleLowerCase("ar").includes(needle)),
  );
  const categories = (cats.data ?? []) as Category[];
  const catTitle = new Map(categories.map((c) => [c.id, c.title]));
  const counts = new Map<string, { all: number; visible: number; open: number }>();
  for (const r of (photos.data ?? []) as { album_id: string; total: number; visible: number; open: number }[]) {
    counts.set(r.album_id, { all: r.total, visible: r.visible, open: r.open });
  }
  const params = { ...(view !== "active" ? { view } : {}), ...(status ? { status } : {}), ...(search ? { q: search } : {}) };
  const cols = "md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem]";
  return (
    <>
      {header}
      <AlbumsTabs view={view} />
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-adm-ink/10 bg-adm-card p-3">
        <p className="ms-1 text-base font-semibold" data-testid="albums-count">
          {rows.length.toLocaleString("en-US")} {rows.length === 1 ? "ألبوم" : "ألبومات"}
        </p>
        <span aria-hidden="true" className="h-8 w-px bg-adm-ink/10" />
        <FilterChips
          base="/admin/albums"
          param="status"
          current={status}
          params={params}
          options={[
            { value: "published", label: "منشور" },
            { value: "draft", label: "مسودة" },
          ]}
        />
        <div className="ms-auto w-full max-w-md">
          <SearchBox base="/admin/albums" q={search} params={params} placeholder="ابحث عن ألبوم" />
        </div>
      </div>
      {view === "trash" ? (
        <div className="mb-4">
          <Notice>الألبومات في السلة مخفية عن الموقع ويمكن استرجاعها. الحذف النهائي من صفحة الألبوم ويتطلب كتابة معرّفه.</Notice>
        </div>
      ) : null}
      {rows.length ? (
        <div className="overflow-hidden rounded-2xl border border-adm-ink/10 bg-adm-card shadow-[0_8px_24px_-20px_rgb(60_45_20/0.4)]">
          <div aria-hidden="true" className={`hidden gap-3 bg-adm-ground px-5 py-3 text-sm font-semibold text-adm-muted md:grid ${cols}`}>
            <span>الألبوم</span>
            <span>التصنيف</span>
            <span>الصور</span>
            <span>حالة النشر</span>
            <span />
          </div>
          <ul aria-label="قائمة الألبومات" className="divide-y divide-adm-ink/10">
            {rows.map((a) => {
              const c = counts.get(a.id) ?? { all: 0, visible: 0, open: 0 };
              return (
                <li key={a.id} data-testid="album-row" data-slug={a.slug} className={`grid items-center gap-x-3 gap-y-2 px-5 py-3 ${cols}`}>
                  <span className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-adm-gold/15 text-adm-gold-deep">
                      <IconImage size={20} />
                    </span>
                    <span className="min-w-0">
                      <Link href={`/admin/albums/${a.id}`} className=" font-semibold break-words underline-offset-2 hover:underline">
                        <bdi dir={bidiDir(a.title)}>{a.title}</bdi>
                      </Link>
                      <span className="block truncate text-[13px] text-adm-muted" dir="ltr" style={{ textAlign: "end" }}>
                        {a.slug}
                      </span>
                    </span>
                  </span>
                  <span className="text-sm break-words">{(a.category_id && catTitle.get(a.category_id)) || "—"}</span>
                  <span className="text-sm">
                    <span className="font-semibold">{c.visible.toLocaleString("en-US")}</span> من {c.all.toLocaleString("en-US")} ظاهرة
                    {c.open ? (
                      <span className="mt-1 flex w-fit items-center gap-1.5 rounded-md bg-adm-gold/20 px-2 py-0.5 text-[13px] font-semibold text-adm-gold-deep" data-testid="album-open-photos">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-adm-gold-hover" />
                        {c.open.toLocaleString("en-US")} غير مكتملة
                      </span>
                    ) : null}
                  </span>
                  <span>
                    {a.deleted_at ? (
                      <StatusPill tone="danger" label="في سلة المحذوفات" icon={null} />
                    ) : a.archived_at ? (
                      <StatusPill label="مؤرشف" icon={null} />
                    ) : a.is_published ? (
                      <StatusPill tone="success" label="منشور" icon={<IconCheck size={14} />} />
                    ) : (
                      <StatusPill label="مسودة" icon={null} />
                    )}
                    {a.published_at ? <span className="mt-1 block text-[13px] text-adm-muted">نُشر في {dateAr(a.published_at)}</span> : null}
                  </span>
                  <span className="md:justify-self-end">
                    <Link href={`/admin/albums/${a.id}`} className={btn("ghost", "gap-2")}>
                      <IconGear size={16} /> إدارة
                    </Link>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="rounded-2xl border border-adm-ink/10 bg-adm-card">
          <EmptyState
            icon={<IconImage size={40} />}
            title={status || search ? "لا توجد ألبومات مطابقة" : view === "trash" ? "سلة المحذوفات فارغة" : view === "archived" ? "لا توجد ألبومات مؤرشفة" : "لا توجد ألبومات بعد"}
            body={view === "active" && !status && !search ? "أنشئ أول ألبوم من «ألبوم جديد»." : undefined}
          />
        </div>
      )}
    </>
  );
}

/** «ألبوم جديد» on its own short page: details + photos → «إنشاء ورفع» (created as a draft, as before). */
export async function AlbumNewPage() {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sb = await db();
  const cats = await sb.from("album_categories").select("id, slug, title, sort_order, is_published").order("sort_order").order("title");
  const categories = (cats.data ?? []) as Category[];
  return (
    <>
      <PageHeader title="ألبوم جديد" back={{ href: "/admin/albums", label: "ألبومات الموقع" }} lead="يُنشأ الألبوم مسودة، ثم تفتح صفحته وتبدأ الصور المختارة بالرفع هناك." />
      <Card className="!rounded-2xl">
        <NewAlbumForm>
          <AlbumFields categories={categories} />
        </NewAlbumForm>
        <p className="mt-2 text-[13px] text-adm-muted">يُنشأ الألبوم مسودة (ما بينشر تلقائياً). الصور المختارة تبلّش ترفع فوراً بصفحة الألبوم، وبتقدر تضيف صور لاحقاً من نفس الصفحة.</p>
      </Card>
    </>
  );
}

/** Short-lived preview URLs, asked from whichever store holds each photo. */
export async function signedMap(sb: SupabaseClient, photos: Photo[], variants: ("thumb" | "display")[]) {
  const out = new Map<string, string>();
  for (const provider of ["supabase", "s3"] as const) {
    const paths = photos.filter((p) => (p.storage_provider ?? "supabase") === provider).flatMap((p) => variants.map((v) => p.variants?.[v])).filter((x): x is string => !!x);
    if (!paths.length) continue;
    for (const [k, v] of await albumStore(provider, sb).signedGet(paths, 600)) out.set(k, v);
  }
  return out;
}

export async function AlbumEditPage({ params, searchParams }: { params: IdParams; searchParams?: SP }) {
  const me = await guard(ADMIN_ROLES);
  if (!me) return <Forbidden />;
  // A Facebook post is the owner's decision (CLAUDE.md): the link is only offered to the owner (the page and the
  // action check the role again on the server).
  const canFacebook = me.role === "owner";
  const { id } = await params;
  // One photo list, two views of it: «التفاصيل» (cover, visibility, status, alt texts, trash) or «الترتيب» (order).
  const view = one((await searchParams)?.view) === "order" ? "order" : "details";
  if (!isUuid(id)) return <LoadError what="الألبوم" />;
  const sb = await db();
  const [albumRes, photosRes, cats] = await Promise.all([
    sb.from("photo_albums").select(ALBUM_COLS).eq("id", id).maybeSingle(),
    allRowsResult((a, b) => sb.from("album_photos").select(PHOTO_COLS).eq("album_id", id).order("sort_order").order("created_at").order("id").range(a, b)),
    sb.from("album_categories").select("id, slug, title, sort_order, is_published").order("sort_order").order("title"),
  ]);
  if (albumRes.error || !albumRes.data) return <LoadError what="الألبوم" />;
  const a = albumRes.data as Album;
  const all = (photosRes.data ?? []) as Photo[];
  const photos = all.filter((p) => !p.deleted_at);
  // Capture times (migration 0054; empty before it): order by time and the suggested occasion date.
  const takenAt = await photoTakenTimes(id);
  const trashed = all.filter((p) => p.deleted_at);
  const categories = (cats.data ?? []) as Category[];
  // Admin previews: short-lived signed URLs (admin storage policy), thumb variant only (never needs the original).
  const urlByPath = await signedMap(sb, all, ["thumb"]);
  const thumbOf = (p: Photo) => (p.variants?.thumb ? (urlByPath.get(p.variants.thumb) ?? null) : null);
  const visible = photos.filter((p) => p.is_published && p.upload_status === "ready").length;
  const notReady = photos.filter((p) => p.upload_status !== "ready").length;
  const readyCount = photos.length - notReady;
  const locked = !!(a.archived_at || a.deleted_at);

  const stateForm = (op: string, label: string, kind: "ghost" | "danger" = "ghost", confirm?: { title: string; body: string; confirmLabel: string }) => (
    <ActionForm action={setAlbumState} submitLabel={label} kind={kind} testId={`album-${op}`} confirm={confirm}>
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="op" value={op} />
    </ActionForm>
  );

  return (
    <>
      <PageHeader
        title={a.title}
        back={{ href: "/admin/albums", label: "الألبومات" }}
        lead={
          <span className="flex flex-wrap items-center gap-2">
            {albumState(a)} · {readyCount} صورة جاهزة · {visible} ظاهرة للزوار
            {notReady ? (
              <span className="text-[13px] text-adm-gold-deep" data-testid="album-not-ready">
                · {notReady} صورة غير جاهزة بعد، لا تظهر في الموقع حتى تجهز
              </span>
            ) : null}
          </span>
        }
        actions={
          <>
            <Link href={`/admin/albums/${a.id}/preview`} className={btn("ghost")} data-testid="album-preview-link">
              معاينة
            </Link>
            {a.deleted_at ? null : (
              <Link href={`/admin/albums/${a.id}/people`} className={btn("ghost")} data-testid="album-people-link">
                الأشخاص
              </Link>
            )}
            {/* Facebook is its own action: publishing on the site and on the Page never imply each other. */}
            {locked || !canFacebook ? null : (
              <Link href={`/admin/albums/${a.id}/facebook`} className={btn("ghost")} data-testid="album-facebook-link">
                نشر على فيسبوك
              </Link>
            )}
            {locked ? null : a.is_published ? (
              <ActionForm
                action={setAlbumPublished}
                submitLabel="إخفاء الألبوم"
                kind="ghost"
                testId="album-unpublish"
                confirm={{ title: "إخفاء هذا الألبوم؟", body: "يختفي الألبوم وكل صوره من الموقع فوراً.", confirmLabel: "إخفاء" }}
              >
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="publish" value="0" />
              </ActionForm>
            ) : (
              <PublishGate albumId={a.id} readyCount={readyCount}>
              <ActionForm
                action={setAlbumPublished}
                submitLabel="نشر الألبوم"
                kind="primary"
                testId="album-publish"
                confirm={{ title: "نشر هذا الألبوم؟", body: `تظهر الصور الظاهرة والجاهزة فقط للعامة مع اسم المصدر ورابطه${notReady ? ` (${notReady} صورة غير جاهزة لن تظهر حتى تجهز)` : ""}. تأكد من وجود موافقة على نشر الصور.`, confirmLabel: "نشر" }}
              >
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="publish" value="1" />
              </ActionForm>
              </PublishGate>
            )}
          </>
        }
      />
      <div className="space-y-4">
        {a.deleted_at ? <Notice tone="danger">هذا الألبوم في سلة المحذوفات ومخفي عن الموقع.</Notice> : a.archived_at ? <Notice>هذا الألبوم مؤرشف ومخفي عن الموقع.</Notice> : null}
        {a.deleted_at ? null : (
          <Card title="أضف صوراً">
            <AlbumUploader albumId={a.id} />
          </Card>
        )}

        <Card title={`الصور (${photos.length})`}>
          {photos.length ? (
            <PhotoViews
              initial={view}
              order={photos.length > 1 ? <PhotoReorder albumId={a.id} items={photos.map((p, i) => ({ id: p.id, thumb: thumbOf(p), label: `الصورة ${i + 1}`, takenAt: takenAt.get(p.id) ?? null }))} /> : null}
              details={
            <BulkAltProvider albumId={a.id}>
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="صور الألبوم" data-testid="album-photos">
              {photos.map((p, i) => {
                const url = thumbOf(p);
                const isCover = a.cover_photo_id === p.id;
                return (
                  <li key={p.id} className="rounded-md border border-adm-ink/10 p-2" data-testid="album-photo" data-photo-id={p.id} data-status={p.upload_status}>
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                      <img src={url} alt={p.alt_text ?? ""} loading="lazy" className="aspect-[4/3] w-full rounded-sm bg-adm-ground object-contain" />
                    ) : (
                      <div className="flex aspect-[4/3] w-full items-center justify-center rounded-sm bg-adm-ground text-sm text-adm-muted">{STATUS_LABEL[p.upload_status] ?? "—"}</div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className="text-[13px] text-adm-muted">#{i + 1}</span>
                      {isCover ? (
                        <span data-testid="photo-cover-badge">
                          <Badge tone="gold">غلاف الألبوم</Badge>
                        </span>
                      ) : null}
                      {p.is_published ? <Badge tone="success">ظاهرة</Badge> : <Badge>مخفية</Badge>}
                      {p.upload_status !== "ready" ? <Badge tone={p.upload_status === "failed" ? "danger" : "neutral"}>{STATUS_LABEL[p.upload_status]}</Badge> : null}
                      {p.upload_status === "ready" && !p.variants?.thumb ? <Badge tone="danger">بلا معاينات</Badge> : null}
                      {p.width && p.height ? (
                        <span className="text-[13px] text-adm-muted" dir="ltr">
                          {p.width}×{p.height}
                        </span>
                      ) : null}
                    </div>
                    {p.upload_status === "failed" && p.last_error ? <p className="mt-1 text-[13px] text-adm-danger-text" data-testid="photo-error">{photoErrorText(p.last_error)}</p> : null}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {!isCover && p.upload_status === "ready" ? (
                        <ActionForm action={setAlbumCover} submitLabel="اجعلها الغلاف" kind="ghost" inline testId="photo-set-cover">
                          <input type="hidden" name="id" value={p.id} />
                        </ActionForm>
                      ) : null}
                      <ActionForm action={setPhotoPublished} submitLabel={p.is_published ? "أخفِها عن الزوار" : "أظهرها"} kind="ghost" inline disabled={!p.is_published && p.upload_status !== "ready"}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="publish" value={p.is_published ? "0" : "1"} />
                      </ActionForm>
                      {p.upload_status === "failed" || p.upload_status === "pending" ? (
                        <ActionForm action={retryAlbumVariants} submitLabel="أعد المحاولة" kind="ghost" inline>
                          <input type="hidden" name="id" value={p.id} />
                        </ActionForm>
                      ) : null}
                    </div>
                    <AltField photoId={p.id} initial={p.alt_text ?? ""} index={i + 1} />
                    {/* Destructive action apart from the everyday ones, with an explicit confirmation. */}
                    <div className="mt-3 flex justify-end border-t border-adm-ink/10 pt-2">
                      <ActionForm
                        action={trashPhoto}
                        submitLabel="احذفها"
                        kind="danger"
                        inline
                        testId="photo-trash"
                        confirm={{ title: `نقل الصورة ${i + 1} إلى السلة؟`, body: "تختفي من الألبوم والموقع، ويمكن استرجاعها من «صور في سلة المحذوفات» أسفل الصفحة.", confirmLabel: "نقل إلى السلة" }}
                      >
                        <input type="hidden" name="id" value={p.id} />
                      </ActionForm>
                    </div>
                  </li>
                );
              })}
            </ol>
            </BulkAltProvider>
              }
            />
          ) : (
            <Notice>لا توجد صور بعد.</Notice>
          )}
        </Card>

        {trashed.length ? (
          <Card title={`صور في سلة المحذوفات (${trashed.length})`}>
            <ul className="grid gap-2 sm:grid-cols-4" data-testid="album-trashed-photos">
              {trashed.map((p) => {
                const url = thumbOf(p);
                return (
                  <li key={p.id} className="rounded-md border border-adm-ink/10 p-2" data-photo-id={p.id}>
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                      <img src={url} alt="" loading="lazy" className="aspect-square w-full rounded-sm bg-adm-ground object-cover opacity-60" />
                    ) : null}
                    <ActionForm action={restorePhoto} submitLabel="استرجاع" kind="ghost" inline>
                      <input type="hidden" name="id" value={p.id} />
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[13px] text-adm-muted">تبقى ملفاتها في التخزين حتى الحذف النهائي للألبوم.</p>
          </Card>
        ) : null}

        <Card title="بيانات الألبوم">
          <ActionForm action={updateAlbum} submitLabel="حفظ" kind="primary" testId="album-edit">
            <input type="hidden" name="id" value={a.id} />
            <AlbumFields a={a} categories={categories} suggestedDate={likelyEventDate([...takenAt.values()])} />
          </ActionForm>
        </Card>

        <Card title="أرشفة وحذف">
          <div className="flex flex-wrap gap-2">
            {a.deleted_at
              ? stateForm("untrash", "استرجاع من سلة المحذوفات")
              : (
                <>
                  {a.archived_at ? stateForm("unarchive", "إخراج من الأرشيف") : stateForm("archive", "أرشفة", "ghost", { title: "أرشفة الألبوم؟", body: "يُخفى من الموقع ويُنقل إلى الأرشيف. يمكن إعادته لاحقاً.", confirmLabel: "أرشفة" })}
                  {stateForm("trash", "نقل إلى سلة المحذوفات", "danger", { title: "نقل الألبوم إلى السلة؟", body: "يُخفى فوراً من الموقع. يمكن استرجاعه من «سلة المحذوفات».", confirmLabel: "نقل" })}
                </>
              )}
          </div>
          {a.deleted_at ? (
            <ActionForm action={purgeAlbum} submitLabel="حذف نهائي" kind="danger" className="mt-4" testId="album-purge">
              <input type="hidden" name="id" value={a.id} />
              <Field label={`للحذف النهائي اكتب معرّف الألبوم: ${a.slug}`} hint="تُحذف كل الصور الأصلية ونسخها من التخزين. لا يمكن التراجع.">
                <input name="confirm_slug" required dir="ltr" autoComplete="off" pattern={a.slug /* slugs are [a-z0-9-] only: no regex escaping needed (escaping "-" is invalid in v-mode) */} className={inputCls} data-testid="album-purge-slug" />
              </Field>
            </ActionForm>
          ) : null}
        </Card>
      </div>
    </>
  );
}

/** Admin-only preview: the public album gallery component, fed with short-lived signed variant URLs so
 *  drafts (and unpublished photos) can be checked before publishing. Nothing here is cached or public. */
export async function AlbumPreviewPage({ params }: { params: IdParams }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const { id } = await params;
  if (!isUuid(id)) return <LoadError what="الألبوم" />;
  const sb = await db();
  const [albumRes, photosRes] = await Promise.all([
    sb.from("photo_albums").select(ALBUM_COLS).eq("id", id).maybeSingle(),
    allRowsResult((a, b) => sb.from("album_photos").select(PHOTO_COLS).eq("album_id", id).is("deleted_at", null).eq("upload_status", "ready").order("sort_order").order("created_at").order("id").range(a, b)),
  ]);
  if (albumRes.error || !albumRes.data) return <LoadError what="الألبوم" />;
  const a = albumRes.data as Album;
  const photos = ((photosRes.data ?? []) as Photo[]).filter((p) => p.variants?.thumb && p.variants?.display);
  const shown = photos.filter((p) => p.is_published);
  const urls = await signedMap(sb, shown, ["thumb", "display"]);
  return (
    <>
      <PageHeader
        title={`معاينة: ${a.title}`}
        back={{ href: `/admin/albums/${a.id}`, label: "العودة إلى الألبوم" }}
        lead={
          <span className="flex flex-wrap items-center gap-2" data-testid="album-preview">
            {albumState(a)} · هكذا سيظهر للزائر ({shown.length} صورة ظاهرة؛ {photos.length - shown.length} مخفية لا تظهر)
          </span>
        }
      />
      <article className="rounded-md bg-ink p-6 text-on-dark">
        <h2 className="text-3xl font-semibold">
          <bdi dir={bidiDir(a.title)}>{a.title}</bdi>
          <span className="text-adm-gold-deep">.</span>
        </h2>
        {a.description ? <p className="mt-3 max-w-3xl whitespace-pre-line text-on-dark/90">{a.description}</p> : null}
        {a.source_label ? <p className="mt-2 text-sm text-muted">المصدر: {a.source_label}</p> : null}
      </article>
      <div className="mt-6 rounded-md bg-adm-ground p-4">
        {shown.length ? (
          <AlbumGallery
            albumTitle={a.title}
            sourceLabel={a.source_label}
            sourceUrl={null}
            photos={shown.map((p) => ({
              id: p.id,
              thumb: urls.get(p.variants!.thumb) ?? "",
              display: urls.get(p.variants!.display) ?? "",
              width: p.width,
              height: p.height,
              alt: p.alt_text ?? "",
            }))}
          />
        ) : (
          <Notice>لا توجد صور ظاهرة جاهزة بعد.</Notice>
        )}
      </div>
    </>
  );
}
