import Link from "next/link";
import type { ReactNode } from "react";
import { bidiDir } from "@/lib/bidi";

/** Admin UI primitives: calm, dense, ink/cream/gold. Server-safe (no hooks). */

export function PageHeader({
  title,
  lead,
  actions,
  back,
}: {
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3.5">
      <div className="min-w-0 flex-[1_1_280px]">
        {back ? (
          <Link href={back.href} className="mb-4 inline-flex min-h-6 items-center text-sm text-adm-gold-deep no-underline hover:text-[#5e4512]">
            → {back.label}
          </Link>
        ) : null}
        <h1 className="text-[28px] leading-[1.3] font-semibold">{title}</h1>
        {lead ? <div className="text-adm-muted">{lead}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({
  title,
  children,
  actions,
  className = "",
  id,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`min-w-0 rounded-adm-card border border-adm-ink/6 bg-adm-card shadow-adm-card ${className}`}>
      {title ? (
        <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-[18px]">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
          </div>
          {actions}
        </div>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

const TONES = {
  neutral: "bg-adm-hidden-bg text-adm-hidden border-transparent",
  gold: "bg-adm-draft-bg text-adm-draft border-transparent",
  success: "bg-adm-pub-bg text-adm-pub border-transparent",
  danger: "bg-adm-danger-bg text-adm-danger-text border-transparent",
  ink: "bg-adm-night text-adm-side-text border-adm-night",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[13px] ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function Table({ head, children, empty, label }: { head: string[]; children: ReactNode; empty?: boolean; label?: string }) {
  return (
    // Focusable scroll region: keyboard users can scroll the table horizontally on narrow screens.
    <div role="region" tabIndex={0} aria-label={label ?? `جدول: ${head.join("، ")}`} className="overflow-x-auto rounded-adm-card border border-adm-ink/6 bg-adm-card shadow-adm-card">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-adm-ink/6 text-start text-[13px] text-adm-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-adm-ink/6 [&>tr:last-child]:border-0 [&>tr:hover]:bg-[#fbf7ee] [&_td]:px-3 [&_td]:py-3.5 [&_td]:align-top">
          {children}
        </tbody>
      </table>
      {empty ? <p className="px-4 py-8 text-center text-adm-muted">لا توجد سجلات مطابقة.</p> : null}
    </div>
  );
}

export function RowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium underline decoration-cream-line underline-offset-4 hover:decoration-gold">
      <bdi dir={bidiDir(children)}>{children}</bdi>
    </Link>
  );
}

function buildHref(base: string, params: Record<string, string>, patch: Record<string, string | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

export function Pagination({
  base,
  page,
  total,
  size,
  params,
  param = "page",
}: {
  base: string;
  page: number;
  total: number;
  size: number;
  params: Record<string, string>;
  param?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return <p className="mt-3 text-sm text-adm-muted">{total} سجل</p>;
  return (
    <nav aria-label="الصفحات" className="mt-3 flex items-center justify-between gap-3 text-sm">
      <span className="text-adm-muted">
        صفحة {page} من {pages} · {total} سجل
      </span>
      <span className="flex gap-2">
        {page > 1 ? (
          <Link className={btn("ghost")} href={buildHref(base, params, { [param]: String(page - 1) })}>
            السابق
          </Link>
        ) : null}
        {page < pages ? (
          <Link className={btn("ghost")} href={buildHref(base, params, { [param]: String(page + 1) })}>
            التالي
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

/** Status filter chips driven by URL params. */
export function FilterChips({
  base,
  param,
  current,
  options,
  params,
}: {
  base: string;
  param: string;
  current: string;
  options: { value: string; label: string }[];
  params: Record<string, string>;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="تصفية">
      {[{ value: "", label: "الكل" }, ...options].map((o) => {
        const active = current === o.value;
        return (
          <Link
            key={o.value || "all"}
            href={buildHref(base, params, { [param]: o.value || null, page: null })}
            aria-current={active ? "true" : undefined}
            className={`inline-flex h-11 items-center rounded-full border px-4 no-underline transition-colors ${
              active ? "border-adm-ink bg-adm-ink text-adm-ground" : "border-adm-ink/20 bg-transparent text-adm-ink hover:border-adm-ink/40"
            }`}
          >
            {o.label}
          </Link>
        );
      })}
    </div>
  );
}

/** GET search form; keeps other params as hidden inputs. */
export function SearchBox({
  base,
  q,
  params,
  placeholder = "بحث بالاسم أو الهاتف",
}: {
  base: string;
  q: string;
  params: Record<string, string>;
  placeholder?: string;
}) {
  return (
    <form action={base} method="get" role="search" className="relative flex w-full max-w-md items-center">
      {Object.entries(params)
        .filter(([k, v]) => k !== "q" && k !== "page" && v)
        .map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
      <label className="sr-only" htmlFor="admin-q">
        بحث
      </label>
      <input id="admin-q" name="q" type="search" defaultValue={q} placeholder={placeholder} className="field !h-11 !min-h-11 !rounded-adm !border-adm-ink/20 !bg-adm-card !ps-11" />
      <button type="submit" aria-label="بحث" className="absolute start-1 inline-flex size-10 items-center justify-center rounded-lg text-adm-muted hover:text-adm-ink">
        <SearchIcon />
      </button>
    </form>
  );
}

export function SearchIcon({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/**
 * Section tabs (links): «الألبومات · التصنيفات · الأرشيف · سلة المحذوفات». The current one is the navy pill.
 * Icons optional. Server-safe.
 */
export function Segmented({
  label,
  tabs,
  current,
  testId = "page-tabs",
}: {
  label: string;
  tabs: { href: string; label: ReactNode; icon?: ReactNode; key?: string }[];
  current: string;
  testId?: string;
}) {
  return (
    <nav aria-label={label} className="mb-4 flex flex-wrap gap-2" data-testid={testId}>
      {tabs.map((t) => {
        const on = (t.key ?? t.href) === current;
        return (
          <a
            key={t.key ?? t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 no-underline transition-colors ${
              on ? "border-adm-ink bg-adm-ink text-adm-ground" : "border-adm-ink/20 bg-transparent text-adm-ink hover:border-adm-ink/40"
            }`}
          >
            {t.icon ? <span aria-hidden="true" className={on ? "text-adm-gold" : "text-adm-muted"}>{t.icon}</span> : null}
            {t.label}
          </a>
        );
      })}
    </nav>
  );
}

/** A compact list: one bordered rounded block, rows separated by hairlines (the designs' list cards). */
export function ListCard({ children, label, testId }: { children: ReactNode; label?: string; testId?: string }) {
  return (
    <ul aria-label={label} data-testid={testId} className="divide-y divide-adm-ink/6 overflow-visible rounded-adm-card border border-adm-ink/6 bg-adm-card shadow-adm-card">
      {children}
    </ul>
  );
}

/** Empty list / day: an icon in a soft circle, a title and one line of help. */
export function EmptyState({ title, body, icon, action }: { title: string; body?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-5 py-12 text-center" role="status">
      {icon ? (
        <span aria-hidden="true" className="mb-3 inline-flex size-16 items-center justify-center rounded-full bg-adm-gold/15 text-adm-gold-deep">
          {icon}
        </span>
      ) : null}
      <p className="text-lg font-semibold">{title}</p>
      {body ? <p className="max-w-sm text-adm-muted">{body}</p> : null}
      {action ? <div className="mt-3.5">{action}</div> : null}
    </div>
  );
}

export function btn(kind: "primary" | "secondary" | "ghost" | "danger" = "secondary", extra = "") {
  const base =
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-adm px-4 no-underline transition-[background,transform] duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50";
  const k =
    kind === "primary"
      ? "min-h-12 bg-adm-gold px-[22px] font-semibold text-adm-night hover:bg-adm-gold-hover"
      : kind === "danger"
        ? "bg-transparent text-adm-danger-text hover:bg-adm-danger-bg"
        : kind === "ghost"
          ? "border border-adm-ink/20 bg-transparent text-adm-ink hover:border-adm-ink/40"
          : "border border-adm-ink bg-transparent font-medium text-adm-ink hover:bg-adm-ink/5";
  return `${base} ${k} ${extra}`;
}

export function Field({
  label,
  children,
  hint,
  className = "",
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-[5px] ${className}`}>
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="text-[13px] text-adm-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls = "field !min-h-12 !rounded-adm !border-adm-ink/22 !bg-white !py-1.5";

export function Stat({ label, value, href, tone }: { label: string; value: ReactNode; href?: string; tone?: Tone }) {
  const inner = (
    <div
      className={`h-full rounded-adm bg-adm-ground px-3.5 py-3 ${tone === "gold" ? "ring-1 ring-adm-gold" : tone === "danger" ? "ring-1 ring-adm-danger/50" : ""}`}
    >
      <p className="text-[26px] leading-[1.2] font-semibold">{value}</p>
      <p className="text-sm text-adm-muted">{label}</p>
    </div>
  );
  return href ? (
    <Link href={href} className="block text-adm-ink no-underline hover:opacity-90">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function DL({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-adm-muted">{k}</dt>
          <dd className="min-w-0 break-words">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`rounded-adm border px-3.5 py-3 ${TONES[tone]}`}>{children}</div>;
}

export function LoadError({ what = "البيانات" }: { what?: string }) {
  return (
    <div role="alert" className="rounded-adm bg-adm-danger-bg px-3.5 py-3 text-adm-danger-text">
      تعذّر تحميل {what} الآن. حدّث الصفحة بعد قليل.
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="جارِ التحميل" className="space-y-4">
      <div className="h-8 w-48 animate-pulse rounded-adm bg-adm-hidden-bg" />
      <div className="h-40 animate-pulse rounded-adm-card bg-adm-hidden-bg/70" />
      <div className="h-64 animate-pulse rounded-adm-card bg-adm-hidden-bg/50" />
    </div>
  );
}
