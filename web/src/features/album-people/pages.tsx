import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { allRows } from "@/lib/supabase/all-rows";
import { albumStore } from "@/lib/album-storage";
import { guard, ADMIN_ROLES, Forbidden } from "@/features/admin/guard";
import { Badge, btn, Card, EmptyState, inputCls, LoadError, Notice, PageHeader } from "@/features/admin/ui";
import { StatusPill } from "@/features/admin/StatusPill";
import { ActionForm } from "@/features/admin/ActionForm";
import { isUuid } from "@/features/admin/result";
import { one, type IdParams, type SP } from "@/features/admin/query";
import { FaceAvatar, type FaceBox } from "@/components/media/gallery/FaceAvatar";
import { photoCountLabel } from "@/components/media/gallery/AlbumCard";
import { deletePerson, mergePeople, publishDraftPeople, purgePeopleData, retryFaceScans, savePersonName, setPeopleGrouping, setPeoplePublic, setPersonStatus } from "./actions";
import { countScans, peopleStatus, PEOPLE_STATUS_LABEL, PEOPLE_STATUS_TONE, scanErrorText, type PeopleStatus } from "./status";
import { PeoplePoll } from "./PeoplePoll";
import { PersonPhotos } from "./PersonPhotos";

/**
 * Admin «الأشخاص» of one album: the switch (with the consent attestation), the analysis status, the review of the
 * groups (name, cover, merge, split by moving photos, hide, publish) and deleting recognition data.
 * Reads go through the signed-in admin's client (RLS: admins only; the face vector column is not readable at all).
 */
type SB = SupabaseClient;
const db = async () => (await createClient()) as unknown as SB;

type Album = { id: string; title: string; slug: string; is_published: boolean; deleted_at: string | null; people_grouping: boolean; people_public: boolean; people_consent_at: string | null };
type Photo = { id: string; variants: Record<string, string> | null; storage_provider: string | null; width: number | null; height: number | null; deleted_at: string | null; sort_order: number };
type Face = { id: string; photo_id: string; person_id: string | null; bx: number; by: number; bw: number; bh: number; score: number; size_px: number };
type Person = { id: string; name: string | null; status: "draft" | "published" | "hidden"; cover_face_id: string | null; created_at: string };
type Scan = { status: string; attempts: number; last_error: string | null };

const PERSON_STATUS: Record<Person["status"], { label: string; tone: "gold" | "success" | "neutral" }> = {
  draft: { label: "بانتظار المراجعة", tone: "gold" },
  published: { label: "منشورة", tone: "success" },
  hidden: { label: "مخفية", tone: "neutral" },
};

/** A group without a name is never presented as somebody: it is «مجموعة بلا اسم (n)» in the admin, and a picture only for visitors. */
const groupLabel = (p: { name: string | null }, n: number) => p.name ?? `مجموعة بلا اسم (${n})`;

async function sign(sb: SB, photos: Photo[], variant: "thumb" | "display"): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const provider of ["supabase", "s3"] as const) {
    const own = photos.filter((p) => (p.storage_provider ?? "supabase") === provider && p.variants?.[variant]);
    if (!own.length) continue;
    const urls = await albumStore(provider, sb).signedGet(own.map((p) => p.variants![variant]), 600);
    for (const p of own) {
      const u = urls.get(p.variants![variant]);
      if (u) out.set(p.id, u);
    }
  }
  return out;
}

type Group = Person & { n: number; faces: Face[]; photoIds: string[]; cover: Face | null };

function buildGroups(people: Person[], faces: Face[], photos: Map<string, Photo>): Group[] {
  const byPerson = new Map<string, Face[]>();
  for (const f of faces) {
    if (!f.person_id) continue;
    const p = photos.get(f.photo_id);
    if (!p || p.deleted_at) continue; // a photo in the trash is not part of the review
    const list = byPerson.get(f.person_id);
    if (list) list.push(f);
    else byPerson.set(f.person_id, [f]);
  }
  return people
    .map((p) => {
      const own = byPerson.get(p.id) ?? [];
      const best = [...own].sort((a, b) => b.size_px * b.score - a.size_px * a.score)[0] ?? null;
      const ids = [...new Set(own.map((f) => f.photo_id))].sort((a, b) => photos.get(a)!.sort_order - photos.get(b)!.sort_order || (a < b ? -1 : 1));
      return { ...p, n: 0, faces: own, photoIds: ids, cover: own.find((f) => f.id === p.cover_face_id) ?? best };
    })
    .sort((a, b) => b.photoIds.length - a.photoIds.length || a.created_at.localeCompare(b.created_at) || (a.id < b.id ? -1 : 1))
    .map((g, i) => ({ ...g, n: i + 1 }));
}

const boxOf = (f: Face | null): FaceBox | null => (f ? [f.bx, f.by, f.bw, f.bh] : null);

export async function AlbumPeoplePage({ params, searchParams }: { params: IdParams; searchParams?: SP }) {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const { id } = await params;
  if (!isUuid(id)) return <LoadError what="الألبوم" />;
  const personId = one((await searchParams)?.person);
  const sb = await db();
  const [albumRes, photoRows, people, faces, scans] = await Promise.all([
    sb.from("photo_albums").select("id, title, slug, is_published, deleted_at, people_grouping, people_public, people_consent_at").eq("id", id).maybeSingle(),
    allRows<Photo, unknown>((a, b) => sb.from("album_photos").select("id, variants, storage_provider, width, height, deleted_at, sort_order").eq("album_id", id).order("sort_order").order("id").range(a, b)),
    allRows<Person, unknown>((a, b) => sb.from("album_people").select("id, name, status, cover_face_id, created_at").eq("album_id", id).order("created_at").order("id").range(a, b)),
    allRows<Face, unknown>((a, b) => sb.from("album_faces").select("id, photo_id, person_id, bx, by, bw, bh, score, size_px").eq("album_id", id).order("id").range(a, b)),
    allRows<Scan, unknown>((a, b) => sb.from("album_face_scans").select("status, attempts, last_error").eq("album_id", id).order("photo_id").range(a, b)),
  ]);
  if (albumRes.error || !albumRes.data) return <LoadError what="الألبوم" />;
  const a = albumRes.data as Album;
  const photos = new Map(photoRows.map((p) => [p.id, p]));
  const groups = buildGroups(people, faces, photos);
  const back = { href: `/admin/albums/${a.id}`, label: a.title };

  if (personId && isUuid(personId)) {
    const g = groups.find((x) => x.id === personId);
    if (!g) return <LoadError what="المجموعة" />;
    return <PersonView sb={sb} album={a} group={g} groups={groups} photos={photos} />;
  }

  const c = countScans(scans);
  const status = peopleStatus({ grouping: a.people_grouping, ...c, drafts: groups.filter((g) => g.status === "draft").length, people: groups.length });
  const total = scans.length;
  const settled = c.done + c.failed;
  const published = groups.filter((g) => g.status === "published").length;
  const drafts = groups.filter((g) => g.status === "draft").length;
  const freeFaces = faces.filter((f) => !f.person_id && photos.get(f.photo_id) && !photos.get(f.photo_id)!.deleted_at).length;
  const firstError = scans.find((s) => s.status === "failed" && s.attempts >= 3)?.last_error;
  const covers = groups.map((g) => (g.cover ? photos.get(g.cover.photo_id) : undefined)).filter((p): p is Photo => !!p);
  const coverUrl = await sign(sb, covers, "display");
  const active = status === "waiting" || status === "analysing";

  return (
    <>
      <PageHeader
        title="الأشخاص في الألبوم"
        back={back}
        lead={<span data-testid="people-lead">يجمع النظام الوجوه المتشابهة داخل هذا الألبوم فقط. الاسم اختياري وتكتبه أنت، ولا يظهر للزوار إلا المجموعات المنشورة.</span>}
      />
      <div className="space-y-4">
        <Card title="تجميع صور الأشخاص" actions={<span data-testid="people-status" data-status={status}><StatusPill label={PEOPLE_STATUS_LABEL[status]} tone={PEOPLE_STATUS_TONE[status]} /></span>}>
          <PeoplePoll active={active} />
          {a.people_grouping ? (
            <div className="space-y-3">
              <p className="m-0" data-testid="people-progress">
                {total ? `حُلّلت ${settled} من ${total} صورة` : "لا توجد صور جاهزة للتحليل بعد"}
                {total ? ` · ${faces.length} وجهاً واضحاً · ${groups.length} مجموعة` : ""}
                {freeFaces ? ` · ${freeFaces} وجهاً ظهر مرة واحدة أو لم يُلحق بمجموعة (صوره تبقى في «كل الصور»)` : ""}
              </p>
              <StatusHelp status={status} />
              {c.failed ? (
                <Notice tone="danger">
                  <span data-testid="people-failed">
                    تعذّر تحليل {c.failed} صورة ({scanErrorText(firstError)}). الصور نفسها سليمة وتظهر في الألبوم؛ يمكنك إعادة المحاولة بأمان، ولن تتكرر النتائج.
                  </span>
                </Notice>
              ) : null}
              <div className="flex flex-wrap items-start gap-3">
                {c.failed || c.pending || c.retrying || c.processing ? (
                  <ActionForm action={retryFaceScans} submitLabel={c.failed ? "أعد المحاولة" : "تابع التحليل الآن"} kind="secondary" testId="people-retry" inline>
                    <input type="hidden" name="id" value={a.id} />
                  </ActionForm>
                ) : null}
                <ActionForm
                  action={setPeopleGrouping}
                  submitLabel="أوقف التجميع"
                  kind="ghost"
                  testId="people-grouping-off"
                  inline
                  confirm={{ title: "إيقاف تجميع صور الأشخاص؟", body: "لن تُحلَّل الصور الجديدة. المجموعات التي راجعتها تبقى كما هي.", confirmLabel: "أوقف" }}
                >
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="on" value="0" />
                </ActionForm>
              </div>
            </div>
          ) : (
            <ActionForm action={setPeopleGrouping} submitLabel="فعّل التجميع وابدأ التحليل" kind="primary" testId="people-grouping-on" disabled={!!a.deleted_at}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="on" value="1" />
              <p className="m-0">
                عند التفعيل تُحلَّل صور هذا الألبوم في الخلفية بعد كل رفع، دون أن ينتظر الرفع أو النشر. التحليل يجري على خادم الموقع ولا تُرسل الصور إلى جهة أخرى.
              </p>
              <ul className="m-0 list-disc space-y-1 ps-5 text-adm-muted">
                <li>بصمات الوجوه بيانات حساسة: تُحفظ لهذا الألبوم فقط، لا تُقارن بألبوم آخر، ولا تصل إلى المتصفح.</li>
                <li>يمكنك حذفها في أي وقت من أسفل هذه الصفحة، لألبوم كامل أو لشخص واحد.</li>
              </ul>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-adm border border-adm-ink/15 bg-white p-3">
                <input type="checkbox" name="consent" value="1" required className="mt-1 size-5 shrink-0" data-testid="people-consent" />
                <span>
                  أؤكد أن أصحاب المناسبة وافقوا على تجميع صور الحاضرين حسب الوجه في هذا الألبوم، وأن موافقة وليّ الأمر موجودة لصور الأطفال التي ستُنشر.
                </span>
              </label>
            </ActionForm>
          )}
        </Card>

        <Card title="عرض «الأشخاص» للزوار" actions={<Badge tone={a.people_public ? "success" : "neutral"}>{a.people_public ? "ظاهر للزوار" : "مخفي عن الزوار"}</Badge>}>
          <p className="mt-0 mb-3 text-adm-muted">
            عند الإظهار يرى زوار صفحة الألبوم تبويب «الأشخاص» وفيه المجموعات المنشورة فقط ({published}). المجموعات غير المراجَعة أو المخفية لا تظهر أبداً.
            {a.is_published ? "" : " الألبوم نفسه غير منشور الآن، فلا يظهر منه شيء."}
          </p>
          <ActionForm action={setPeoplePublic} submitLabel={a.people_public ? "أخفِ «الأشخاص» عن الزوار" : "أظهر «الأشخاص» للزوار"} kind={a.people_public ? "ghost" : "secondary"} testId="people-public-toggle" inline>
            <input type="hidden" name="id" value={a.id} />
            <input type="hidden" name="on" value={a.people_public ? "0" : "1"} />
          </ActionForm>
        </Card>

        <Card
          title={`المجموعات (${groups.length})`}
          actions={
            groups.length ? (
              <ActionForm action={publishDraftPeople} submitLabel={`انشر كل المجموعات${drafts ? ` (${drafts})` : ""}`} kind="primary" testId="people-publish-all" inline disabled={!drafts}>
                <input type="hidden" name="id" value={a.id} />
              </ActionForm>
            ) : null
          }
        >
          {groups.length ? (
            <ol className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2" aria-label="مجموعات الأشخاص" data-testid="people-groups">
              {groups.map((g) => {
                const cover = g.cover ? photos.get(g.cover.photo_id) : undefined;
                const others = groups.filter((x) => x.id !== g.id);
                const st = PERSON_STATUS[g.status];
                return (
                  <li key={g.id} className="rounded-adm border border-adm-ink/10 bg-white p-3" data-testid="people-group" data-person-id={g.id} data-status={g.status}>
                    <div className="flex items-start gap-3">
                      <FaceAvatar src={cover ? (coverUrl.get(cover.id) ?? null) : null} box={boxOf(g.cover)} width={cover?.width ?? null} height={cover?.height ?? null} size="4.5rem" className="!bg-adm-ground" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill label={st.label} tone={st.tone} />
                          <span className="text-[13px] text-adm-muted" data-testid="people-group-count">{photoCountLabel(g.photoIds.length)}</span>
                        </div>
                        <ActionForm action={savePersonName} submitLabel="حفظ الاسم" kind="ghost" inline className="mt-2" testId="person-name-form">
                          <input type="hidden" name="person" value={g.id} />
                          <input
                            name="name"
                            defaultValue={g.name ?? ""}
                            maxLength={80}
                            aria-label={`اسم ${groupLabel(g, g.n)}`}
                            placeholder="الاسم (اختياري)"
                            autoComplete="off"
                            className={`${inputCls} min-w-0 flex-1`}
                            data-testid="person-name"
                          />
                        </ActionForm>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-start gap-2">
                      <Link href={`/admin/albums/${a.id}/people?person=${g.id}`} className={btn("ghost")} data-testid="person-open">
                        راجع الصور
                      </Link>
                      {g.status === "published" ? null : (
                        <ActionForm action={setPersonStatus} submitLabel="انشر" kind="secondary" inline testId="person-publish">
                          <input type="hidden" name="person" value={g.id} />
                          <input type="hidden" name="status" value="published" />
                        </ActionForm>
                      )}
                      {g.status === "hidden" ? (
                        <ActionForm action={setPersonStatus} submitLabel="أعد للمراجعة" kind="ghost" inline testId="person-unhide">
                          <input type="hidden" name="person" value={g.id} />
                          <input type="hidden" name="status" value="draft" />
                        </ActionForm>
                      ) : (
                        <ActionForm action={setPersonStatus} submitLabel="أخفِ" kind="ghost" inline testId="person-hide">
                          <input type="hidden" name="person" value={g.id} />
                          <input type="hidden" name="status" value="hidden" />
                        </ActionForm>
                      )}
                      <ActionForm
                        action={deletePerson}
                        submitLabel="احذف"
                        kind="danger"
                        inline
                        testId="person-delete"
                        confirm={{ title: `حذف ${groupLabel(g, g.n)}؟`, body: "تُحذف المجموعة وبيانات التعرف الخاصة بها نهائياً. الصور نفسها تبقى في الألبوم.", confirmLabel: "احذف" }}
                      >
                        <input type="hidden" name="person" value={g.id} />
                      </ActionForm>
                    </div>
                    {others.length ? (
                      <ActionForm
                        action={mergePeople}
                        submitLabel="ادمج"
                        kind="ghost"
                        inline
                        className="mt-2"
                        testId="person-merge"
                        confirm={{ title: "دمج المجموعتين؟", body: "تنتقل صور هذه المجموعة إلى المجموعة المختارة، وتبقى المجموعة المختارة باسمها وحالتها.", confirmLabel: "ادمج" }}
                      >
                        <input type="hidden" name="person" value={g.id} />
                        <select name="target" required defaultValue="" aria-label={`ادمج ${groupLabel(g, g.n)} مع`} className={`${inputCls} min-w-0 flex-1`} data-testid="person-merge-target">
                          <option value="" disabled>
                            الشخص نفسه في مجموعة أخرى؟ اختر للدمج
                          </option>
                          {others.map((o) => (
                            <option key={o.id} value={o.id}>
                              {groupLabel(o, o.n)} — {photoCountLabel(o.photoIds.length)}
                            </option>
                          ))}
                        </select>
                      </ActionForm>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState
              title={a.people_grouping ? (active ? "التحليل جارٍ" : "لا توجد مجموعات") : "التجميع غير مفعّل"}
              body={
                a.people_grouping
                  ? active
                    ? "تظهر المجموعات هنا عند انتهاء التحليل."
                    : "لم يُعثر على شخص يظهر في صورتين على الأقل. الصور التي لا وجه واضح فيها تبقى في «كل الصور»."
                  : "فعّل التجميع من الأعلى ليبدأ تحليل صور هذا الألبوم."
              }
            />
          )}
        </Card>

        {faces.length || groups.length || scans.length ? (
          <Card title="حذف بيانات التعرف">
            <p className="mt-0 mb-3 text-adm-muted">الحذف نهائي ويخص هذا الألبوم فقط. الصور نفسها لا تُمس.</p>
            <div className="flex flex-wrap items-start gap-3">
              <ActionForm
                action={purgePeopleData}
                submitLabel="احذف بصمات الوجوه وأبقِ المجموعات"
                kind="ghost"
                inline
                testId="people-purge-vectors"
                confirm={{ title: "حذف بصمات الوجوه؟", body: "تبقى المجموعات التي راجعتها ونشرتها، لكن الصور التي تُرفع لاحقاً لن تنضم إليها تلقائياً.", confirmLabel: "احذف البصمات" }}
              >
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="scope" value="vectors" />
              </ActionForm>
              <ActionForm
                action={purgePeopleData}
                submitLabel="احذف كل شيء"
                kind="danger"
                inline
                testId="people-purge-all"
                confirm={{ title: "حذف كل بيانات التعرف؟", body: "تُحذف البصمات والمجموعات والأسماء لهذا الألبوم، ويختفي عرض «الأشخاص» من الموقع، ويتوقف التجميع.", confirmLabel: "احذف كل شيء" }}
              >
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="scope" value="all" />
              </ActionForm>
            </div>
          </Card>
        ) : null}
      </div>
    </>
  );
}

function StatusHelp({ status }: { status: PeopleStatus }) {
  const text: Record<PeopleStatus, string> = {
    off: "",
    waiting: "الصور في الطابور. يبدأ التحليل خلال دقيقة، ولا يحتاج بقاء هذه الصفحة مفتوحة.",
    analysing: "التحليل جارٍ في الخلفية. تتحدّث هذه الصفحة تلقائياً.",
    review: "انتهى التحليل. راجع المجموعات، اكتب الأسماء، ثم انشر ما تعتمده.",
    ready: "كل المجموعات مراجَعة.",
    failed: "لم يكتمل التحليل. أعد المحاولة.",
  };
  return text[status] ? <p className="m-0 text-adm-muted" data-testid="people-status-help">{text[status]}</p> : null;
}

async function PersonView({ sb, album, group, groups, photos }: { sb: SB; album: Album; group: Group; groups: Group[]; photos: Map<string, Photo> }) {
  const own = group.photoIds.map((id) => photos.get(id)!).filter(Boolean);
  const [thumbs, coverUrl] = await Promise.all([sign(sb, own, "thumb"), group.cover && photos.get(group.cover.photo_id) ? sign(sb, [photos.get(group.cover.photo_id)!], "display") : Promise.resolve(new Map<string, string>())]);
  const cover = group.cover ? photos.get(group.cover.photo_id) : undefined;
  const st = PERSON_STATUS[group.status];
  // where this person's face is in each photo (the largest, when the group holds two faces of one photo)
  const faceIn = new Map<string, Face>();
  for (const f of group.faces) {
    const cur = faceIn.get(f.photo_id);
    if (!cur || f.size_px > cur.size_px) faceIn.set(f.photo_id, f);
  }
  return (
    <>
      <PageHeader title={groupLabel(group, group.n)} back={{ href: `/admin/albums/${album.id}/people`, label: "الأشخاص في الألبوم" }} lead={<span>{photoCountLabel(own.length)} · {album.title}</span>} actions={<StatusPill label={st.label} tone={st.tone} />} />
      <div className="space-y-4">
        <Card title="الاسم والغلاف">
          <div className="flex flex-wrap items-start gap-4">
            <FaceAvatar src={cover ? (coverUrl.get(cover.id) ?? null) : null} box={boxOf(group.cover)} width={cover?.width ?? null} height={cover?.height ?? null} size="6rem" className="!bg-adm-ground" />
            <div className="min-w-0 flex-1 space-y-2">
              <ActionForm action={savePersonName} submitLabel="حفظ الاسم" kind="secondary" inline testId="person-name-form">
                <input type="hidden" name="person" value={group.id} />
                <input name="name" defaultValue={group.name ?? ""} maxLength={80} aria-label="اسم الشخص" placeholder="الاسم (اختياري)" autoComplete="off" className={`${inputCls} min-w-0 flex-1`} data-testid="person-name" />
              </ActionForm>
              <p className="m-0 text-[13px] text-adm-muted">الاسم اختياري، ويظهر للزوار كما تكتبه بعد النشر؛ بدونه تظهر المجموعة بصورة الوجه فقط. النظام لا يعرف من هو الشخص؛ هو يجمع الوجوه المتشابهة فقط.</p>
            </div>
          </div>
        </Card>
        <Card title={`الصور (${own.length})`}>
          {own.length ? (
            <PersonPhotos
              personId={group.id}
              coverPhotoId={group.cover?.photo_id ?? null}
              photos={own.map((p, i) => {
                const f = faceIn.get(p.id);
                return { id: p.id, thumb: thumbs.get(p.id) ?? null, label: `الصورة ${i + 1}`, width: p.width, height: p.height, box: f ? ([f.bx, f.by, f.bw, f.bh] as const) : null };
              })}
              targets={groups.filter((g) => g.id !== group.id).map((g) => ({ id: g.id, label: `${groupLabel(g, g.n)} — ${photoCountLabel(g.photoIds.length)}` }))}
            />
          ) : (
            <EmptyState title="لا صور في هذه المجموعة" body="نُقلت صورها أو حُذفت. يمكنك حذف المجموعة من قائمة الأشخاص." />
          )}
        </Card>
      </div>
    </>
  );
}
