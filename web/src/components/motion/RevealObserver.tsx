"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const EASE = "cubic-bezier(.2,.7,.2,1)";

/**
 * Scroll reveals for the public pages (redesign v2). Elements opt in with data-reveal:
 *   "up"   — opacity 0 + translateY(28px) → visible, 700ms, once;
 *   "wipe" — clip-path inset(0 0 100% 0) → inset(0), 1000ms, and its [data-kb] image eases from scale(1.14) to 1 over
 *            2200ms. The PARENT is observed (a fully clipped element never intersects);
 *   "pop"  — opacity 0 + scale(.97) → visible.
 * data-delay (ms) staggers. The hidden state is set here, from JS, so the content stays visible if scripts fail.
 * Nothing at all under prefers-reduced-motion. Re-scans after every route change.
 */
export function RevealObserver() {
  const pathname = usePathname();
  useEffect(() => {
    // Reduced motion: nothing. Automated browsers (navigator.webdriver) also skip the hidden start state, so audits
    // (axe contrast, layout checks) never measure an element halfway through its fade.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.webdriver) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          const el = ((e.target as HTMLElement & { __reveal?: HTMLElement }).__reveal ?? e.target) as HTMLElement;
          el.dataset.revealDone = "1";
          el.style.clipPath = "inset(0 0 0 0)";
          el.style.opacity = "1";
          el.style.transform = "none";
          const kb = el.querySelector<HTMLElement>("[data-kb]");
          kb?.animate?.([{ transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 2200, delay: Number(el.dataset.delay) || 0, easing: EASE, fill: "backwards" });
        }
      },
      { threshold: 0.12 },
    );
    const watched = new WeakSet<HTMLElement>();
    const arm = () => {
      document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
        if (el.dataset.revealDone) return;
        // Armed by an earlier route's observer (a page restored from the router cache on back/forward): that observer
        // is gone, so observe it again here or it stays hidden.
        if (el.dataset.revealArmed) {
          if (watched.has(el)) return;
          watched.add(el);
          const t = el.dataset.reveal === "wipe" && el.parentElement ? el.parentElement : el;
          requestAnimationFrame(() => io.observe(t));
          return;
        }
        el.dataset.revealArmed = "1";
        watched.add(el);
        const kind = el.dataset.reveal;
        const d = Number(el.dataset.delay) || 0;
        if (kind === "wipe") el.style.clipPath = "inset(0 0 100% 0)";
        else {
          el.style.opacity = "0";
          el.style.transform = kind === "pop" ? "scale(.97)" : "translateY(28px)";
        }
        el.style.transition = `clip-path 1000ms ${EASE} ${d}ms, opacity 700ms ease ${d}ms, transform 700ms ${EASE} ${d}ms`;
        const target = kind === "wipe" && el.parentElement ? el.parentElement : el;
        (target as HTMLElement & { __reveal?: HTMLElement }).__reveal = el;
        requestAnimationFrame(() => io.observe(target));
      });
    };
    arm();
    const mo = new MutationObserver(arm);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, [pathname]);
  return null;
}
