"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const EASE = "cubic-bezier(.6,0,.4,1)";

/**
 * Page cut (redesign v2): on an in-site navigation a night panel wipes up over the page (300ms), the route changes,
 * then after an 80ms hold the panel wipes away upwards (420ms). Never delays navigation more than 300ms.
 * Skipped for modified clicks, new tabs, downloads, hash/same-page links, external links and under reduced motion.
 */
export function PageCut() {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const pending = useRef(false);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.dataset.noCut !== undefined) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname) return; // query/hash changes on the same page: no cut
      if (/^\/(admin|portal|login|auth|p|a)(\/|$)/.test(url.pathname)) return;
      const cut = ref.current;
      if (!cut?.animate) return;
      e.preventDefault();
      pending.current = true;
      cut.style.display = "block";
      // Safety: a navigation that never lands (error, same route) must not leave the page covered.
      setTimeout(() => {
        if (!pending.current) return;
        pending.current = false;
        cut.getAnimations().forEach((an) => an.cancel());
        cut.style.display = "none";
      }, 4000);
      cut.animate([{ clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: 300, easing: EASE, fill: "forwards" })
        .finished.then(() => router.push(url.pathname + url.search + url.hash))
        .catch(() => router.push(url.pathname + url.search + url.hash));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);

  useEffect(() => {
    const cut = ref.current;
    if (!pending.current || !cut) return;
    pending.current = false;
    const t = setTimeout(() => {
      cut
        .animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(0 0 100% 0)" }], { duration: 420, easing: EASE, fill: "forwards" })
        .finished.finally(() => {
          cut.style.display = "none";
        });
    }, 80);
    return () => clearTimeout(t);
  }, [pathname]);

  return <div ref={ref} aria-hidden="true" className="v2-cut" />;
}
