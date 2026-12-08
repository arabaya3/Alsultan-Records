"use client";

import { useEffect } from "react";

/**
 * Hero drift (redesign v2): elements with data-drift move on scroll by scrollY × factor (−0.05 / −0.11 / −0.02),
 * rAF-throttled. Off under prefers-reduced-motion.
 */
export function HeroDrift() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-drift]"));
    if (!els.length) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const y = window.scrollY;
      for (const el of els) el.style.translate = `0 ${(y * Number(el.dataset.drift)).toFixed(1)}px`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
