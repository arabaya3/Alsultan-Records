import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hebronToday, isOfferActive } from "@/features/public-content/cms-model";
import { runStorageCleanup } from "@/features/projects/actions";
import { ActionForm } from "./ActionForm";
import { Forbidden, guard, ALL_STAFF } from "./guard";
import { fmtDayLong, isoInDays, todayISO } from "./format";
import { formatMinor } from "./money";
import { EVENT_STATUS, eventTypeLabel } from "./labels";

type Attention = { title: string; sub: string; cta: string; href: string; tone: "draft" | "danger" | "muted" };

const DOT = { draft: "bg-[#C8872A]", danger: "bg-adm-danger", muted: "bg-[#8E93A3]" } as const;

/** Content saved as a draft, per list (design handoff «يحتاج انتباهك»): [table, list page, title]. */
const DRAFT_LISTS = [
  ["showcase_videos", "/admin/videos", "الفيديوهات"],
  ["photo_albums", "/admin/albums", "الألبومات"],
  ["packages", "/admin/content/packages", "البكجات"],
  ["offers", "/admin/content/offers", "العروض"],
  ["announcements", "/admin/content/announcements", "الإعلانات"],
] as const;

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-adm-card bg-adm-card p-5 shadow-adm-card" data-testid={testId}>
      <h2 className="text-[19px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/**
 * «اليوم» (design handoff): a greeting with today's date, quick «+» buttons, «يحتاج انتباهك» (only things that wait for
 * someone: unpublished drafts, failed uploads, alerts, offers ending soon), this week's events and, for admins,
 * «ما يراه الزوار الآن». Every number is a real count read under the caller's own permissions.
 */
export async function Today() {
  const session = await guard(ALL_STAFF);
  if (!session) return <Forbidden />;
  const sb = await createClient();
  const isStaff = session.role === "staff";
  const today = todayISO();
  const weekEnd = todayISO(6);
  const head = { count: "exact" as const, head: true };

  const week = await sb
    .from("events")
    .select("id, title, event_type, event_date, venue, city, status")
    .gte("event_date", today)
    .lte("event_date", weekEnd)
    .is("deleted_at", null)
    .order("event_date")
    .limit(20);

  const attention: Attention[] = [];
  let siteStats: { n: number | string; label: string; href: string }[] = [];
  let stuckFiles = 0;

  if (isStaff) {
    const due = await sb.from("deliverables").select("id", head).not("status", "in", "(approved,delivered)").lte("due_at", isoInDays(3));
    if ((due.count ?? 0) > 0) attention.push({ title: `${due.count} تسليم خلال 3 أيام أو متأخر`, sub: "من مناسباتك.", cta: "افتح", href: "/admin/production?due=soon", tone: "draft" });
  } else {
    const in14 = todayISO(14);
    const [homeDraft, drafts, failed, bookings, due, reviews, selections, support, cleanup, summary, offers, albums, videos, packages] = await Promise.all([
      sb.from("home_drafts").select("key", head),
      Promise.all(DRAFT_LISTS.map(([table]) => sb.from(table as "packages").select("id", head).eq("status", "draft"))),
      sb.from("album_photos").select("id", head).eq("upload_status", "failed").is("deleted_at", null),
      sb.from("booking_requests").select("id", head).eq("status", "new"),
      sb.from("deliverables").select("id", head).not("status", "in", "(approved,delivered)").lte("due_at", isoInDays(3)),
      sb.from("reviews").select("id", head).eq("status", "pending"),
      sb.from("album_selections").select("id", head).eq("status", "submitted"),
      sb.from("support_requests").select("id", head).eq("status", "open"),
      sb.rpc("storage_cleanup_pending"),
      sb.rpc("admin_financial_summary", { p_from: "2000-01-01", p_to: today }),
      sb.from("offers").select("id, title, status, starts_on, ends_on").eq("status", "published"),
      sb.from("photo_albums").select("id", head).eq("is_published", true).is("deleted_at", null),
      sb.from("showcase_videos").select("id", head).eq("is_published", true),
      sb.from("packages").select("id", head).eq("status", "published"),
    ]);

    if ((homeDraft.count ?? 0) > 0) attention.push({ title: "تعديلات على الصفحة الرئيسية لم تُنشر", sub: "الزوار ما زالوا يرون النسخة القديمة.", cta: "راجع وانشر", href: "/admin/content/home", tone: "draft" });
    drafts.forEach((r, i) => {
      const n = r.count ?? 0;
      const [, href, title] = DRAFT_LISTS[i];
      if (n > 0) attention.push({ title: `${n} مسودة في ${title}`, sub: "محفوظة هنا ولا يراها الزوار.", cta: "افتح", href: `${href}?status=draft`, tone: "draft" });
    });
    if ((failed.count ?? 0) > 0) attention.push({ title: `${failed.count} صورة فشل رفعها`, sub: "افتح الألبوم وأعد المحاولة.", cta: "افتح الألبومات", href: "/admin/albums", tone: "danger" });
    const alerts = [
      [bookings.count, "طلب حجز جديد", "/admin/bookings?status=new"],
      [due.count, "تسليم خلال 3 أيام أو متأخر", "/admin/production?due=soon"],
      [reviews.count, "تقييم بانتظار المراجعة", "/admin/reviews?status=pending"],
      [selections.count, "اختيار ألبوم أرسله عميل", "/admin/production/albums"],
      [support.count, "طلب دعم مفتوح", "/admin/support?status=open"],
    ] as const;
    for (const [n, label, href] of alerts) if ((n ?? 0) > 0) attention.push({ title: `${n} ${label}`, sub: "بانتظار ردّك.", cta: "افتح", href, tone: "draft" });
    const outstanding = summary.data?.[0]?.outstanding ?? 0;
    if (outstanding > 0) attention.push({ title: `أرصدة غير مدفوعة: ${formatMinor(outstanding)}`, sub: "على العقود المعتمدة.", cta: "افتح المالية", href: "/admin/finance", tone: "danger" });
    const hToday = hebronToday();
    for (const o of offers.data ?? []) {
      if (o.ends_on && o.ends_on >= hToday && o.ends_on <= in14) {
        attention.push({ title: `عرض «${o.title}» ينتهي في ${fmtDayLong(o.ends_on)}`, sub: "يختفي من الموقع تلقائياً بعد هذا اليوم.", cta: "افتح العرض", href: `/admin/content/offers/${o.id}`, tone: "muted" });
      }
    }
    stuckFiles = (cleanup.data?.[0]?.failing ?? 0) + (cleanup.data?.[0]?.dead ?? 0);
    const n = (c: number | null, e: unknown) => (e ? "—" : (c ?? 0));
    siteStats = [
      { n: offers.error ? "—" : (offers.data ?? []).filter((o) => isOfferActive(o, hToday)).length, label: "عروض جارية", href: "/admin/content/offers" },
      { n: n(albums.count, albums.error), label: "ألبومات منشورة", href: "/admin/albums" },
      { n: n(videos.count, videos.error), label: "فيديو منشور", href: "/admin/videos" },
      { n: n(packages.count, packages.error), label: "بكجات منشورة", href: "/admin/content/packages" },
    ];
  }

  const quick = isStaff
    ? []
    : [
        ["فيديو", "/admin/videos"],
        ["ألبوم صور", "/admin/albums/new"],
        ["عرض", "/admin/content/offers/new"],
        ["مناسبة", "/admin/events/new"],
      ];

  return (
    <div className="flex flex-col gap-5" data-testid="today">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.3] font-semibold">{isStaff ? `أهلاً${session.fullName ? ` ${session.fullName}` : ""}` : "أهلاً بك في لوحة السلطان"}</h1>
          <p className="text-adm-muted" data-testid="today-date">
            {fmtDayLong(today, true)}
          </p>
        </div>
        {quick.length ? (
          <nav aria-label="إضافة سريعة" className="flex flex-wrap gap-2" data-testid="quick-actions">
            {quick.map(([label, href]) => (
              <Link key={href} href={href} className="inline-flex h-11 items-center rounded-adm border border-adm-ink/15 bg-adm-card px-4 font-semibold transition-colors hover:border-adm-gold hover:bg-[#FBF4E2]">
                + {label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>

      {stuckFiles > 0 ? (
        <div role="status" className="flex flex-col gap-3 rounded-adm-card border border-adm-gold bg-adm-card p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="cleanup-notice">
          <p className="text-sm">ما زالت ملفات صور محذوفة في التخزين ({stuckFiles}). اضغط الزر لحذفها نهائياً، ولن تتأثر أي صورة منشورة.</p>
          <ActionForm action={runStorageCleanup} submitLabel="نظّفها الآن" kind="primary" testId="cleanup-form" />
        </div>
      ) : null}

      <div className="grid items-start gap-5 adm-mid:grid-cols-2">
        <Section title="يحتاج انتباهك" testId="attention">
          {attention.length ? (
            <ul className="flex flex-col divide-y divide-adm-ink/8">
              {attention.map((a) => (
                <li key={a.title}>
                  <Link href={a.href} className="flex min-h-14 items-center gap-3 py-2.5 hover:text-adm-gold-deep">
                    <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${DOT[a.tone]}`} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{a.title}</span>
                      <span className="text-[13px] text-adm-muted">{a.sub}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-adm-gold-deep">{a.cta} ←</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-adm-muted">كل شيء منشور ومكتمل. لا يوجد ما ينتظرك.</p>
          )}
        </Section>
        <Section title={isStaff ? "مناسباتي هذا الأسبوع" : "مناسبات هذا الأسبوع"} testId="week">
          {week.error ? (
            <p className="text-adm-danger-text">تعذّر تحميل المناسبات.</p>
          ) : week.data?.length ? (
            <ul className="flex flex-col divide-y divide-adm-ink/8">
              {week.data.map((e) => {
                const [, m, d] = (e.event_date ?? "").split("-").map(Number);
                return (
                  <li key={e.id}>
                    <Link href={`/admin/events/${e.id}`} className="flex min-h-14 items-center gap-3 py-2.5 hover:text-adm-gold-deep">
                      <span className="flex w-14 shrink-0 flex-col items-center rounded-adm bg-adm-ground py-1.5 leading-tight">
                        <span className="text-lg font-semibold">{d || "—"}</span>
                        <span className="text-[11px] text-adm-muted">{m ? fmtDayLong(e.event_date).split(" ").slice(1, -1).join(" ") : ""}</span>
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold break-words">{e.title}</span>
                        <span className="text-[13px] text-adm-muted">
                          {eventTypeLabel(e.event_type)}
                          {e.venue || e.city ? ` · ${e.venue ?? e.city}` : ""} · {EVENT_STATUS[e.status]}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-adm-muted">لا مناسبات في الأيام السبعة القادمة.</p>
          )}
        </Section>
      </div>

      {siteStats.length ? (
        <Section title="ما يراه الزوار الآن" testId="site-status">
          <ul className="grid grid-cols-2 gap-3 adm-mid:grid-cols-4">
            {siteStats.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex flex-col gap-1 rounded-adm border border-adm-ink/10 p-4 transition-colors hover:border-adm-gold">
                  <span className="text-[28px] leading-none font-semibold" dir="ltr">
                    {s.n}
                  </span>
                  <span className="text-sm text-adm-muted">{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
