"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { activeHref, crumbFor, type NavGroup } from "./nav";

export type DraftsChip = { count: number; href: string } | null;

/**
 * Admin chrome (design handoff): night sidebar ≥1100px; below it a «القائمة» button opens the same menu as a sheet;
 * below 760px a bottom bar (اليوم، الموقع، المناسبات، المزيد). Sticky translucent top bar with the breadcrumb, the
 * «N تعديلات لم تُنشر» chip and «افتح الموقع ↗». Links are role-filtered upstream (UX only; every page re-checks).
 */
export function AdminShell({
  groups,
  name,
  roleLabel,
  signOut,
  drafts,
  children,
}: {
  groups: NavGroup[];
  name: string;
  roleLabel: string;
  signOut: () => Promise<void>;
  drafts: DraftsChip;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const current = activeHref(groups, pathname);
  const crumb = crumbFor(groups, pathname);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const navList = (sheet: boolean) => (
    <nav aria-label="أقسام لوحة الإدارة" className={sheet ? "" : "flex-1"}>
      {groups.map((g, gi) => (
        <div key={g.title || `g${gi}`} className={sheet ? "mb-3" : "mt-3.5"}>
          {g.title ? <p className="px-2.5 pb-1 text-[13px] text-adm-side-muted">{g.title}</p> : null}
          <ul>
            {g.items.map((i) => {
              const on = i.href === current;
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    onClick={() => setMenu(false)}
                    aria-current={on ? "page" : undefined}
                    className={`flex items-center justify-between rounded-adm px-3 no-underline transition-colors ${sheet ? "h-[46px] px-2.5" : "h-[42px]"} ${
                      on
                        ? "bg-adm-gold/16 font-semibold text-adm-side-on shadow-[inset_-3px_0_0_var(--color-adm-gold)]"
                        : "text-adm-side-text hover:bg-adm-side-text/8"
                    }`}
                  >
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const me = (
    <div className="text-sm">
      <p className="truncate font-medium">{name}</p>
      <p className="text-adm-side-muted">{roleLabel}</p>
      <form action={signOut}>
        <button type="submit" className="min-h-11 text-[13px] text-[#a7a9b4] underline-offset-4 hover:underline">
          تسجيل الخروج
        </button>
      </form>
    </div>
  );

  const flat = groups.flatMap((g) => g.items);
  const find = (href: string) => flat.find((i) => i.href === href);
  const siteHome = find("/admin/content/home");
  const events = find("/admin/events");
  const bottom = [
    { href: "/admin", label: "اليوم", on: current === "/admin" },
    siteHome ? { href: siteHome.href, label: "الموقع", on: groups.find((g) => g.title === "الموقع")?.items.some((i) => i.href === current) ?? false } : null,
    events ? { href: events.href, label: events.label, on: current === events.href } : null,
  ].filter(Boolean) as { href: string; label: string; on: boolean }[];

  return (
    <div className="adm-ui flex min-h-dvh bg-adm-ground font-sans text-base leading-[1.65] text-adm-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-adm focus:bg-adm-gold focus:px-4 focus:py-2 focus:text-adm-night"
      >
        تخطَّ إلى المحتوى
      </a>
      <aside
        id="admin-nav"
        className="sticky top-0 hidden h-dvh w-[236px] shrink-0 flex-col overflow-y-auto bg-adm-night px-3.5 py-5 text-adm-side-text adm-wide:flex"
      >
        <Link href="/admin" className="flex items-center gap-2.5 px-2 pb-4 text-adm-side-text no-underline">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-main.webp" alt="" className="h-[38px] w-auto" />
          <span className="leading-[1.3] font-semibold">لوحة السلطان</span>
        </Link>
        {navList(false)}
        <div className="mt-4 border-t border-adm-side-text/12 px-2.5 pt-3">{me}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-[70px] adm-mid:pb-0">
        <div className="sticky top-0 z-[5] flex min-h-11 flex-wrap items-center gap-3 border-b border-adm-ink/7 bg-adm-ground/80 px-4 py-2.5 backdrop-blur-md adm-mid:px-6 adm-wide:px-8">
          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            aria-controls="admin-menu-sheet"
            className="hidden h-11 rounded-adm border border-adm-ink/20 bg-adm-card px-3.5 adm-mid:inline-flex adm-mid:items-center adm-wide:hidden"
          >
            القائمة
          </button>
          <p className="min-w-[120px] flex-1 text-sm text-adm-muted" data-testid="admin-crumb">
            {crumb}
          </p>
          {drafts && drafts.count > 0 ? (
            <Link
              href={drafts.href}
              data-testid="drafts-chip"
              className="flex h-9 items-center gap-2 rounded-full bg-adm-draft-bg px-3 text-sm text-adm-draft no-underline"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-[#c8872a]" />
              {drafts.count === 1 ? "1 تعديل لم يُنشر" : `${drafts.count} تعديلات لم تُنشر`}
            </Link>
          ) : null}
          <a href="/" target="_blank" rel="noopener" className="text-sm text-adm-gold-deep no-underline hover:text-[#5e4512]">
            افتح الموقع ↗
          </a>
        </div>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 pt-6 pb-12 adm-mid:px-6 adm-wide:px-8">
          <div className="max-w-[1180px]">{children}</div>
        </main>
      </div>

      <nav aria-label="التنقل السريع" className="fixed inset-x-0 bottom-0 z-[8] flex border-t border-adm-side-text/12 bg-adm-night adm-mid:hidden">
        {bottom.map((b) => (
          <Link
            key={b.href}
            href={b.href}
            aria-current={b.on ? "page" : undefined}
            className={`flex h-[58px] flex-1 items-center justify-center text-sm no-underline ${b.on ? "font-semibold text-adm-side-on" : "text-adm-side-text"}`}
          >
            {b.label}
          </Link>
        ))}
        <button type="button" onClick={() => setMenu(true)} aria-expanded={menu} aria-controls="admin-menu-sheet" className="flex h-[58px] flex-1 items-center justify-center text-sm text-adm-side-text">
          المزيد
        </button>
      </nav>

      {menu ? (
        <>
          <div aria-hidden="true" onClick={() => setMenu(false)} className="fixed inset-0 z-20 bg-adm-night/50" />
          <div
            id="admin-menu-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="القائمة"
            className="fixed inset-y-0 start-0 z-[21] w-[270px] max-w-[86%] overflow-y-auto bg-adm-night px-3.5 py-[18px] text-adm-side-text"
          >
            <button type="button" autoFocus onClick={() => setMenu(false)} className="mb-2 min-h-11 rounded-adm px-2.5 text-sm text-[#a7a9b4]">
              إغلاق القائمة
            </button>
            {navList(true)}
            <div className="border-t border-adm-side-text/12 px-2.5 pt-3">{me}</div>
          </div>
        </>
      ) : null}
    </div>
  );
}
