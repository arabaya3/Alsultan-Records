"use client";

import Link from "next/link";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { useActiveHref, usePathActiveHref } from "./HeaderNav";

type NavLink = { href: string; label: string };

function MenuLinks({ links, active, onNavigate }: { links: NavLink[]; active: string | null; onNavigate: () => void }) {
  return (
    <ul className="mt-6 flex flex-col font-amiri text-[30px] font-bold">
      {links.map((l) => (
        <li key={l.href}>
          <Link
            href={l.href}
            aria-current={active === l.href ? "page" : undefined}
            className={`block border-b border-[rgb(237_230_214/0.1)] py-4 no-underline ${active === l.href ? "text-gold" : "text-ivory"}`}
            onClick={onNavigate}
          >
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
function LiveMenuLinks(p: { links: NavLink[]; onNavigate: () => void }) {
  return <MenuLinks {...p} active={useActiveHref(p.links)} />;
}
function PathMenuLinks(p: { links: NavLink[]; onNavigate: () => void }) {
  return <MenuLinks {...p} active={usePathActiveHref(p.links)} />;
}

/**
 * Redesign v2 phone menu: full screen — logo and ✕, the nav in Amiri 30, the current offer card, then «تسجيل الدخول»
 * and the primary WhatsApp button at the bottom. Focus trap, Escape closes, focus returns to the toggle.
 */
export function MobileMenu({
  bookHref,
  links,
  logo,
  offer,
}: {
  bookHref: string | null;
  links: NavLink[];
  logo: string | null;
  offer: { href: string; title: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const toggle = toggleRef.current;
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
    focusables()[0]?.focus();
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      toggle?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="فتح القائمة"
        onClick={() => setOpen(true)}
        className="flex size-11 flex-col items-center justify-center gap-1.5"
      >
        <span aria-hidden="true" className="h-0.5 w-[22px] bg-ivory" />
        <span aria-hidden="true" className="h-0.5 w-[22px] bg-ivory" />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-label="القائمة"
        hidden={!open}
        className="fixed inset-0 z-40 flex-col overflow-y-auto bg-night px-5 text-ivory [&:not([hidden])]:flex"
      >
        <div className="flex h-16 shrink-0 items-center justify-between">
          {/* The logo links home; the click bubbles here so the menu closes (on the home page the route does not change). */}
          <span className="contents" onClick={close}>
            <Logo height={40} src={logo} />
          </span>
          <button type="button" onClick={close} aria-label="إغلاق القائمة" aria-expanded={open} aria-controls={panelId} className="flex size-11 items-center justify-center text-xl">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <nav aria-label="القائمة الرئيسية">
          <Suspense fallback={<PathMenuLinks links={links} onNavigate={close} />}>
            <LiveMenuLinks links={links} onNavigate={close} />
          </Suspense>
        </nav>
        {offer ? (
          <Link href={offer.href} onClick={close} data-menu-offer className="mt-5 block rounded-[2px] bg-night-2 p-4 text-ivory no-underline">
            <span className="block text-[13px] text-gold">عرض لفترة محدودة</span>
            <span className="block font-medium">{offer.title} ←</span>
          </Link>
        ) : null}
        <div className="flex-1" />
        <Link href="/login" onClick={close} data-login-link className="flex h-11 items-center text-[15px] text-ivory-muted no-underline">
          تسجيل الدخول
        </Link>
        <a
          href={bookHref ?? "/contact"}
          {...(bookHref ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          onClick={close}
          className="v2-btn mt-2 mb-7 w-full"
        >
          تواصل عبر واتساب
        </a>
      </div>
    </>
  );
}
