import { LONG_TEXT, LONG_TEXT_HINT } from "@/lib/text-limits";
import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { youTubeThumbUrl, youTubeWatchUrl } from "@/lib/youtube";
import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { PageTabs, VIDEOS_TABS } from "@/features/cms-admin/pages/shared";
import { Badge, btn, Card, DL, EmptyState, Field, inputCls, LoadError, Notice, PageHeader, SearchBox } from "@/features/admin/ui";
import { Modal } from "@/features/admin/Modal";
import { isUuid } from "@/features/admin/result";
import { ReelFileUploader } from "./ReelFileUploader";
import { YouTubeFields } from "./YouTubeFields";
import { SwitchField } from "@/features/admin/SwitchField";
import { PhotoPicker, type PickPhoto } from "@/features/cms-admin/fields";
import { pickPhotos } from "@/features/cms-admin/data";
import type { SupabaseClient } from "@supabase/supabase-js";
import { one, type IdParams, type SP } from "@/features/admin/query";
import { createCategory, createVideo, deleteCategory, deleteVideo, markReviewed, moveCategory, restoreYouTubeTitle, setCategoryPublished, setVideoPublished, updateCategory, updateVideo } from "./actions";

// title_source / needs_review are admin-only: column grants exclude them for the shared `authenticated`
// role, so they are read from the admin-only view showcase_video_admin_details and merged by id.
const COLS = "id, youtube_id, title, description, duration_seconds, published_at, is_promo, sort_order, status, role, pinned, custom_cover_photo_id";
const ADMIN_COLS = "video_id, title_source, needs_review";
type AdminFlags = { video_id: string; title_source: string; needs_review: boolean };

type VideoRow = {
  id: string;
  youtube_id: string;
  title: string;
  title_source: string;
  needs_review: boolean;
  description: string | null;
  sort_order: number;
  status: "published" | "draft" | "hidden";
  is_promo: boolean;
  role: string;
  pinned: boolean;
  custom_cover_photo_id: string | null;
};
type Category = { id: string; slug: string; title: string; sort_order: number; is_published: boolean };
type Link_ = { video_id: string; category_id: string; is_primary: boolean };
type Details = {
  youtube_title: string | null;
  youtube_description: string | null;
  original_title: string | null;
  source: string | null;
  verification_notes: string | null;
  review_note: string | null;
  reviewed_at: string | null;
};

/** Visible choice buttons (≤6 options, design handoff): a radio group drawn as pills. */
function Choices({ name, legend, options, value, hint, testId }: { name: string; legend: string; options: { value: string; label: string }[]; value: string; hint?: string; testId?: string }) {
  return (
    <fieldset className="flex flex-col gap-[5px]" data-testid={testId}>
      <legend className="mb-[5px] font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label
            key={o.value}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-adm border border-adm-ink/20 px-3.5 py-1.5 has-[:checked]:border-adm-ink has-[:checked]:bg-adm-ink has-[:checked]:text-adm-ground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-adm-gold"
          >
            <input type="radio" name={name} value={o.value} defaultChecked={value === o.value} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {hint ? <span className="text-[13px] text-adm-muted">{hint}</span> : null}
    </fieldset>
  );
}

/**
 * Video form (design handoff): link, title (filled from YouTube), one category; the rest behind «+ خيارات إضافية».
 * Settings the drawer does not show keep their stored values (hidden inputs): the display order, and categories the
 * video already had besides the chosen one. On the edit page the cover photo and the review flag stay editable.
 */
function VideoFields({ v, cats, links, details, photos }: { v?: VideoRow; cats: Category[]; links: Link_[]; details?: Details | null; photos?: PickPhoto[] }) {
  const primary = links.find((l) => l.is_primary)?.category_id ?? (v ? "" : (cats[0]?.id ?? ""));
  const others = links.filter((l) => !l.is_primary).map((l) => l.category_id);
  return (
    <div className="flex flex-col gap-4">
      <YouTubeFields
        defaultLink={v ? youTubeWatchUrl(v.youtube_id) : ""}
        defaultTitle={v?.title ?? ""}
        titleHint={v ? (v.title_source === "youtube" ? "مطابق لعنوان يوتيوب. إن غيّرته يبقى كما كتبته." : "عنوان كتبته أنت: لا يغيّره يوتيوب.") : undefined}
      />
      {cats.length ? (
        <Choices
          name="primary_category"
          legend="التصنيف"
          options={cats.map((c) => ({ value: c.id, label: c.is_published ? c.title : `${c.title} (مخفي)` }))}
          value={primary}
          hint="يحدد أين يجده الزائر عند التصفية في «أعمالنا»."
          testId="video-categories"
        />
      ) : (
        <p className="text-adm-muted">
          لا توجد تصنيفات بعد. <Link href="/admin/videos/categories">أضف تصنيفاً</Link>.
        </p>
      )}
      {others.map((id) => (
        <input key={id} type="hidden" name="category_ids" value={id} />
      ))}
      <input type="hidden" name="sort_order" value={v?.sort_order ?? 100} />
      <details className="group flex flex-col gap-4" data-testid="video-more-options">
        <summary className="flex min-h-[46px] cursor-pointer list-none items-center rounded-adm border border-dashed border-adm-ink/30 px-3.5 font-medium [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">+ خيارات إضافية (اختيارية)</span>
          <span className="hidden group-open:inline">− أخفِ الخيارات الإضافية</span>
        </summary>
        <div className="mt-4 flex flex-col gap-4">
          <Choices
            name="role"
            legend="أين يظهر؟"
            options={[
              { value: "work", label: "أعمالنا" },
              { value: "promo", label: "برومو" },
              { value: "both", label: "أعمالنا وبرومو" },
            ]}
            value={v?.role ?? "work"}
            testId="video-role"
          />
          <SwitchField name="pinned" label="ثبّته أول القائمة" defaultChecked={v?.pinned ?? false} onText="مثبّت في أول القائمة" offText="يُرتَّب حسب الأحدث" />
          <SwitchField name="is_promo" label="الفيديو التعريفي في الرئيسية" defaultChecked={v?.is_promo ?? false} onText="يحل محل الفيديو التعريفي الحالي" offText="لا" />
          <Field label="وصف (اختياري)" hint={LONG_TEXT_HINT}>
            <textarea name="description" rows={3} maxLength={LONG_TEXT} defaultValue={v?.description ?? ""} className="rounded-adm border border-adm-ink/22 bg-white px-3 py-2.5 leading-[1.7]" />
          </Field>
          {v && photos ? (
            <>
              <PhotoPicker name="custom_cover_photo_id" label="صورة بدل صورة يوتيوب (اختياري)" photos={photos} defaultValue={v.custom_cover_photo_id} />
              <SwitchField name="needs_review" label="يحتاج مراجعة" defaultChecked={v.needs_review} onText="يظهر في «يحتاج مراجعة»" offText="لا" />
              <Field label="ملاحظة المراجعة (للإدارة فقط)" hint="إطفاء «يحتاج مراجعة» يسجّل وقت المراجعة.">
                <textarea name="review_note" rows={2} maxLength={2000} defaultValue={details?.review_note ?? ""} className="rounded-adm border border-adm-ink/22 bg-white px-3 py-2.5" />
              </Field>
            </>
          ) : (
            <>
              <input type="hidden" name="custom_cover_photo_id" value="" />
            </>
          )}
        </div>
      </details>
    </div>
  );
}

async function loadCategories(sb: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await sb.from("video_categories").select("id, slug, title, sort_order, is_published").order("sort_order").order("created_at");
  return { cats: (data ?? []) as Category[], error };
}

type Status = "published" | "draft" | "hidden";
const STATUS: Record<Status, { label: string; tone: "success" | "gold" | "neutral" }> = {
  published: { label: "منشور", tone: "success" },
  draft: { label: "مسودة · لا يراها الزوار", tone: "gold" },
  hidden: { label: "مخفي", tone: "neutral" },
};

export async function VideosPage({ searchParams }: { searchParams: SP }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sp = await searchParams;
  const statusRaw = one(sp.status);
  const status = statusRaw === "published" || statusRaw === "draft" || statusRaw === "hidden" ? statusRaw : "";
  const review = one(sp.filter) === "review";
  const q = one(sp.q).trim();
  const sb = await createClient();
  const [{ data, error }, flagsRes, { cats, error: ce }, linksRes] = await Promise.all([
    sb.from("showcase_videos").select(COLS).order("sort_order").order("created_at"),
    sb.from("showcase_video_admin_details").select(ADMIN_COLS),
    loadCategories(sb),
    sb.from("showcase_video_categories").select("video_id, category_id, is_primary"),
  ]);
  if (error || flagsRes.error || ce || linksRes.error) return <LoadError what="الفيديوهات" />;
  const flags = new Map(((flagsRes.data ?? []) as AdminFlags[]).map((f) => [f.video_id, f]));
  const links = (linksRes.data ?? []) as Link_[];
  const catById = new Map(cats.map((c) => [c.id, c]));
  const all = ((data ?? []) as Omit<VideoRow, "title_source" | "needs_review">[]).map(
    (r) => ({ ...r, title_source: flags.get(r.id)?.title_source ?? "youtube", needs_review: flags.get(r.id)?.needs_review ?? false }) as VideoRow,
  );
  const needle = q.toLocaleLowerCase("ar");
  const rows = all
    .filter((r) => !status || r.status === status)
    .filter((r) => !review || r.needs_review)
    .filter((r) => !needle || `${r.title} ${r.youtube_id}`.toLocaleLowerCase("ar").includes(needle));
  const params = { ...(status ? { status } : {}), ...(review ? { filter: "review" } : {}), ...(q ? { q } : {}) };
  const count = (s: Status) => all.filter((r) => r.status === s).length;
  const chip = (value: string, label: string, n: number) => {
    const p = new URLSearchParams({ ...(value ? { status: value } : {}), ...(q ? { q } : {}) });
    const on = !review && status === value;
    return (
      <Link
        key={value || "all"}
        href={p.toString() ? `/admin/videos?${p}` : "/admin/videos"}
        aria-current={on ? "true" : undefined}
        className={`inline-flex h-11 items-center gap-1 rounded-full border px-4 no-underline ${on ? "border-adm-ink bg-adm-ink text-adm-ground" : "border-adm-ink/20 text-adm-ink hover:border-adm-ink/40"}`}
      >
        {label} <span className="text-[13px] opacity-70">{n}</span>
      </Link>
    );
  };
  const reviewN = all.filter((r) => r.needs_review).length;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="الفيديوهات"
        lead="فيديوهات يوتيوب التي تظهر في صفحة «أعمالنا»."
        actions={
          <Modal title="أضف فيديو" testId="video-create-modal" trigger={<>+ أضف فيديو</>} triggerClassName={btn("primary")}>
            <p className="mb-4 text-sm text-adm-muted">الحقول الأساسية فقط. الباقي اختياري.</p>
            <ActionForm
              action={createVideo}
              submitLabel="نشر"
              kind="primary"
              submitName="intent"
              submitValue="publish"
              secondary={{ label: "حفظ كمسودة", value: "draft" }}
              foot="«نشر» يظهره للزوار فوراً. «حفظ كمسودة» يحفظه هنا فقط."
              resetOnSuccess
              testId="video-create"
            >
              <VideoFields cats={cats} links={[]} />
            </ActionForm>
          </Modal>
        }
      />
      <PageTabs label="أقسام الفيديوهات" tabs={VIDEOS_TABS} current="/admin/videos" />
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[220px] flex-[1_1_220px]">
          <SearchBox base="/admin/videos" q={q} params={params} placeholder="ابحث بعنوان الفيديو" />
        </div>
        <nav aria-label="تصفية حسب الحالة" className="flex flex-wrap gap-2" data-testid="status-filters">
          {chip("", "الكل", all.length)}
          {chip("published", "منشور", count("published"))}
          {chip("draft", "مسودة", count("draft"))}
          {chip("hidden", "مخفي", count("hidden"))}
          {reviewN ? (
            <Link
              href={`/admin/videos?filter=review${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              aria-current={review ? "true" : undefined}
              className={`inline-flex h-11 items-center gap-1 rounded-full border px-4 no-underline ${review ? "border-adm-ink bg-adm-ink text-adm-ground" : "border-adm-ink/20 text-adm-ink hover:border-adm-ink/40"}`}
            >
              يحتاج مراجعة <span className="text-[13px] opacity-70">{reviewN}</span>
            </Link>
          ) : null}
        </nav>
      </div>
      <div className="overflow-hidden rounded-adm-card border border-adm-ink/6 bg-adm-card shadow-adm-card">
        {rows.length ? (
          <ul aria-label="قائمة الفيديوهات">
            {rows.map((v, i) => {
              const primary = links.find((l) => l.video_id === v.id && l.is_primary) ?? links.find((l) => l.video_id === v.id);
              const st = STATUS[v.status];
              const tags = [catById.get(primary?.category_id ?? "")?.title, v.is_promo ? "الفيديو التعريفي" : null, v.pinned ? "مثبّت" : null, v.needs_review ? "يحتاج مراجعة" : null].filter(Boolean);
              return (
                <li
                  key={v.id}
                  data-testid="video-row"
                  data-youtube-id={v.youtube_id}
                  className={`flex flex-wrap items-center gap-3.5 px-5 py-3.5 transition-colors hover:bg-[#fbf7ee] ${i ? "border-t border-adm-ink/6" : ""}`}
                >
                  <Image src={youTubeThumbUrl(v.youtube_id)} alt="" width={96} height={54} className="h-[54px] w-24 shrink-0 rounded-md bg-[#111727] object-cover" />
                  <Link href={`/admin/videos/${v.id}`} className="min-w-0 flex-[1_1_220px] text-adm-ink no-underline" data-testid="video-title">
                    <span className="block font-medium">{v.title}</span>
                    <span className="block text-sm text-adm-muted">{tags.length ? tags.join(" · ") : "بلا تصنيف"}</span>
                  </Link>
                  <span className="shrink-0">
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-1.5" data-testid="video-actions">
                    <ActionForm action={setVideoPublished} submitLabel={v.status === "published" ? "إخفاء" : "نشر"} kind="secondary" inline className="[&_button]:!min-h-10">
                      <input type="hidden" name="id" value={v.id} />
                      <input type="hidden" name="publish" value={v.status === "published" ? "0" : "1"} />
                    </ActionForm>
                    {v.needs_review ? (
                      <ActionForm action={markReviewed} submitLabel="تمت المراجعة" kind="ghost" inline className="[&_button]:!min-h-10">
                        <input type="hidden" name="id" value={v.id} />
                      </ActionForm>
                    ) : null}
                    <Link href={`/admin/videos/${v.id}`} className={btn("ghost", "!min-h-10")}>
                      تعديل
                    </Link>
                    <ActionForm
                      action={deleteVideo}
                      submitLabel="حذف"
                      kind="danger"
                      inline
                      className="[&_button]:!min-h-10"
                      confirm={{ title: `حذف «${v.title}»؟`, body: "الحذف نهائي ولا يمكن التراجع عنه. إن أردت إخفاءه فقط عن الزوار استخدم «إخفاء». لا يتأثر الفيديو على يوتيوب.", confirmLabel: "نعم، احذف نهائياً" }}
                    >
                      <input type="hidden" name="id" value={v.id} />
                    </ActionForm>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={all.length ? "لا توجد نتائج مطابقة" : "لا يوجد فيديو بعد"}
            body={all.length ? "غيّر البحث أو التصفية." : "ابدأ بإضافة أول فيديو."}
          />
        )}
      </div>
      <p className="text-sm text-adm-muted">«نشر» يظهره للزوار. «إخفاء» يزيله عن الزوار ويبقيه هنا. «حذف» نهائي.</p>
    </div>
  );
}

export async function VideoEditPage({ params }: { params: IdParams }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const { id } = await params;
  if (!isUuid(id)) return <LoadError what="الفيديو" />;
  const sb = await createClient();
  const [row, details, { cats }, linksRes] = await Promise.all([
    sb.from("showcase_videos").select(COLS).eq("id", id).maybeSingle(),
    sb
      .from("showcase_video_admin_details")
      .select("original_title, source, verification_notes, youtube_title, youtube_description, review_note, reviewed_at, title_source, needs_review")
      .eq("video_id", id)
      .maybeSingle(),
    loadCategories(sb),
    sb.from("showcase_video_categories").select("video_id, category_id, is_primary").eq("video_id", id),
  ]);
  const photos = await pickPhotos(sb as unknown as SupabaseClient);
  if (row.error || !row.data) return <LoadError what="الفيديو" />;
  const { data: reelFile } = await (sb as unknown as SupabaseClient).from("reel_videos").select("id, upload_status, width, height").eq("showcase_video_id", id).maybeSingle();
  const v = {
    ...(row.data as Omit<VideoRow, "title_source" | "needs_review">),
    title_source: details.data?.title_source ?? "youtube",
    needs_review: details.data?.needs_review ?? false,
  } as VideoRow;
  const d = details.data as Details | null;
  const canRestore = !!d?.youtube_title && (v.title_source !== "youtube" || v.title !== d.youtube_title);
  return (
    <>
      <PageHeader title={v.title} back={{ href: "/admin/videos", label: "الفيديوهات" }} />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          {v.needs_review ? (
            <Notice tone="danger">
              <strong>تحتاج مراجعة.</strong> {d?.review_note ?? ""}
            </Notice>
          ) : null}
          <Card title="تعديل فيديو">
            <ActionForm
              action={updateVideo}
              submitLabel="نشر"
              kind="primary"
              submitName="intent"
              submitValue="publish"
              secondary={{ label: "حفظ كمسودة", value: "draft" }}
              foot="«نشر» يظهره للزوار فوراً. «حفظ كمسودة» يحفظه هنا فقط."
              testId="video-edit"
            >
              <input type="hidden" name="id" value={v.id} />
              <VideoFields v={v} cats={cats} links={(linksRes.data ?? []) as Link_[]} details={d} photos={photos} />
            </ActionForm>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="الملف الأصلي لوضع الريلز">
            <ReelFileUploader
              videoId={v.id}
              current={reelFile ? { id: reelFile.id as string, status: reelFile.upload_status as string, width: (reelFile.width as number | null) ?? null, height: (reelFile.height as number | null) ?? null } : null}
            />
          </Card>
          <Card title="المعاينة">
            <Image src={youTubeThumbUrl(v.youtube_id)} alt="" width={480} height={270} className="w-full rounded-sm" />
            <a href={youTubeWatchUrl(v.youtube_id)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm underline" dir="ltr">
              {youTubeWatchUrl(v.youtube_id)}
            </a>
          </Card>
          <Card title="عنوان YouTube">
            <p className="whitespace-normal break-words text-sm" data-testid="youtube-title">
              {d?.youtube_title ?? "—"}
            </p>
            <p className="mt-1 text-xs text-on-cream-muted">
              {v.title_source === "manual" ? "العنوان المعروض يدوي حالياً." : "العنوان المعروض يتبع YouTube."}
            </p>
            {canRestore ? (
              <div className="mt-3">
                <ActionForm action={restoreYouTubeTitle} submitLabel="استعادة عنوان YouTube" kind="ghost" testId="restore-title">
                  <input type="hidden" name="id" value={v.id} />
                </ActionForm>
              </div>
            ) : null}
          </Card>
          <Card title="سجل المصدر (للإدارة فقط)">
            <DL
              items={[
                ["العنوان الأصلي", d?.original_title ?? "—"],
                ["وصف YouTube", d?.youtube_description ? <span className="whitespace-pre-line">{d.youtube_description}</span> : "—"],
                ["المصدر", d?.source ?? "—"],
                ["آخر مراجعة", d?.reviewed_at ? new Date(d.reviewed_at).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" }) : "—"],
                ["ملاحظات التحقق", d?.verification_notes ? <span className="whitespace-pre-line">{d.verification_notes}</span> : "—"],
              ]}
            />
          </Card>
          <Card title="حذف">
            <ActionForm
              action={deleteVideo}
              submitLabel="حذف الفيديو"
              kind="danger"
              confirm={{ title: "حذف هذا الفيديو؟", body: "يُزال من الموقع ومن القائمة. لا يتأثر الفيديو على يوتيوب.", confirmLabel: "حذف" }}
            >
              <input type="hidden" name="id" value={v.id} />
              <input type="hidden" name="from" value="edit" />
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ categories
function CategoryFields({ c }: { c?: Category }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="الاسم" className="sm:col-span-2">
        <input name="title" required minLength={2} maxLength={60} defaultValue={c?.title ?? ""} className={inputCls} />
      </Field>
      <Field label="المعرّف (slug)" hint="a-z و 0-9 و _">
        <input name="slug" required pattern="[a-z0-9_]{2,30}" maxLength={30} dir="ltr" defaultValue={c?.slug ?? ""} className={inputCls} />
      </Field>
      <Field label="الترتيب">
        <input name="sort_order" type="number" inputMode="numeric" min={-1000} max={100000} step={1} defaultValue={c?.sort_order ?? 100} className={inputCls} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-4">
        <input type="checkbox" name="is_published" defaultChecked={c ? c.is_published : true} /> منشور في الموقع
      </label>
    </div>
  );
}

export async function VideoCategoriesPage() {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const sb = await createClient();
  const [{ cats, error }, linksRes] = await Promise.all([loadCategories(sb), sb.from("showcase_video_categories").select("category_id")]);
  if (error) return <LoadError what="التصنيفات" />;
  const count = new Map<string, number>();
  for (const l of linksRes.data ?? []) count.set(l.category_id, (count.get(l.category_id) ?? 0) + 1);
  return (
    <>
      <PageHeader title="تصنيفات الفيديو" back={{ href: "/admin/videos", label: "الفيديوهات" }} lead="تُعرض المنشورة منها كمرشّحات في صفحة الفيديو العامة. الاستيراد لا يغيّر اسم أو ترتيب أو نشر تصنيف موجود." />
      <PageTabs label="أقسام الفيديوهات" tabs={VIDEOS_TABS} current="/admin/videos/categories" />
      <div className="space-y-4">
        <ol className="space-y-3" aria-label="قائمة التصنيفات">
          {cats.map((c, i) => (
            <li key={c.id} data-testid="category-row" data-slug={c.slug}>
              <Card
                title={c.title}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    {c.is_published ? <Badge tone="success">منشور</Badge> : <Badge>مخفي</Badge>}
                    <span className="text-xs text-on-cream-muted">{count.get(c.id) ?? 0} فيديو</span>
                    <ActionForm action={moveCategory} submitLabel="↑ أعلى" kind="ghost" inline disabled={i === 0}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="dir" value="up" />
                    </ActionForm>
                    <ActionForm action={moveCategory} submitLabel="↓ أسفل" kind="ghost" inline disabled={i === cats.length - 1}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="dir" value="down" />
                    </ActionForm>
                    <ActionForm action={setCategoryPublished} submitLabel={c.is_published ? "إخفاء" : "نشر"} kind="ghost" inline>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="publish" value={c.is_published ? "0" : "1"} />
                    </ActionForm>
                    <ActionForm
                      action={deleteCategory}
                      submitLabel="حذف"
                      kind="danger"
                      inline
                      confirm={{ title: `حذف تصنيف «${c.title}»؟`, body: "يُزال من كل الفيديوهات المرتبطة به. الفيديوهات نفسها لا تُحذف.", confirmLabel: "حذف" }}
                    >
                      <input type="hidden" name="id" value={c.id} />
                    </ActionForm>
                  </div>
                }
              >
                <ActionForm action={updateCategory} submitLabel="حفظ" kind="secondary" testId={`category-edit-${c.slug}`}>
                  <input type="hidden" name="id" value={c.id} />
                  <CategoryFields c={c} />
                </ActionForm>
              </Card>
            </li>
          ))}
        </ol>
        {!cats.length ? <Notice>لا توجد تصنيفات بعد.</Notice> : null}
        <Card title="إضافة تصنيف">
          <ActionForm action={createCategory} submitLabel="إضافة" kind="primary" resetOnSuccess testId="category-create">
            <CategoryFields />
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
