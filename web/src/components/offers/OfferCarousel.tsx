"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type CarouselOffer = {
  slug: string;
  href: string;
  title: string;
  /** The offer's own first line (description or first item); never invented. Kept for callers; not shown in the strip. */
  sub: string | null;
  /** The offer's own image (through /p), or null. Kept for callers; not shown in the strip. */
  image: string | null;
};

/** Owner request: one offer at a time, the next one every 3 s. */
const INTERVAL = 3000;
const OUT_MS = 300;

/**
 * «عروض التصوير» strip under the home hero (owner design 2026-11-28): one active offer at a time — its title, a
 * «لفترة محدودة» badge and «تفاصيل العرض», which always opens the offer that is on screen. Several offers: the next one
 * every 3 s with a soft rise, back to the first after the last; no arrows or dots. The timer pauses while the pointer is
 * over the strip, while keyboard focus is inside it, while the tab is hidden, and never runs under reduced motion; when
 * it resumes the current offer gets a full 3 s again (no jump). One offer: no change. None: nothing (no empty band).
 * Both slides share one grid cell, so the strip keeps its height while they change. Timers are cleared on unmount.
 */
export function OfferCarousel({ offers }: { offers: CarouselOffer[] }) {
  const [i, setI] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);
  const root = useRef<HTMLElement>(null);
  const many = offers.length > 1;
  const paused = hover || focus || hidden || reduced;

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const setM = () => setReduced(m.matches);
    const setV = () => setHidden(document.visibilityState === "hidden");
    setM();
    setV();
    m.addEventListener("change", setM);
    document.addEventListener("visibilitychange", setV);
    return () => {
      m.removeEventListener("change", setM);
      document.removeEventListener("visibilitychange", setV);
    };
  }, []);

  // One timer for the current offer; any pause clears it, and resuming starts a fresh full interval.
  useEffect(() => {
    if (!many || paused) return;
    const t = window.setTimeout(() => {
      setLeaving(i);
      setI((cur) => (cur + 1) % offers.length);
    }, INTERVAL);
    return () => window.clearTimeout(t);
  }, [i, many, paused, offers.length]);

  // The leaving slide is dropped once it has faded.
  useEffect(() => {
    if (leaving === null) return;
    const t = window.setTimeout(() => setLeaving(null), OUT_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);

  if (!offers.length) return null;
  const at = Math.min(i, offers.length - 1);

  const slide = (n: number, current: boolean) => {
    const o = offers[n];
    return (
      <div
        key={`${o.slug}-${current ? "c" : "l"}`}
        aria-hidden={current ? undefined : true}
        inert={current ? undefined : true}
        data-offer-slide={current ? o.slug : undefined}
        className={`[grid-area:1/1] flex min-w-0 flex-col items-center gap-3 text-center sm:flex-row sm:gap-5 sm:text-start ${
          current ? (leaving !== null ? "offer-swap-in" : "") : "offer-swap-out"
        }`}
      >
        <span className="flex min-w-0 flex-1 flex-col items-center gap-2 sm:flex-row sm:gap-4">
          <span className="min-w-0 font-display text-xl leading-snug font-bold break-words sm:text-2xl lg:text-[1.75rem]">
            <bdi>{o.title}</bdi>
          </span>
          <span data-offer-badge className="shrink-0 rounded-full bg-gold px-3 py-1 text-sm font-bold text-ink">
            لفترة محدودة
          </span>
        </span>
        <Link
          href={o.href}
          tabIndex={current ? undefined : -1}
          data-offer-carousel-link={current ? o.slug : undefined}
          className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-gold/80 px-7 text-base font-semibold text-ivory transition-colors hover:bg-gold hover:text-ink"
        >
          تفاصيل العرض
        </Link>
      </div>
    );
  };

  return (
    <section
      ref={root}
      aria-label="عروض التصوير"
      data-offer-carousel
      data-paused={paused ? "1" : "0"}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node)) setFocus(false);
      }}
      className="offer-strip-shine relative border-y border-gold/35 text-ivory"
    >
      <div className="flex flex-col items-center gap-3 px-2 py-4 sm:min-h-[5.5rem] sm:flex-row sm:gap-6 sm:py-3">
        <p className="flex shrink-0 items-center gap-3 text-base text-ivory/90 sm:text-lg">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-gold shadow-[0_0_10px_2px_rgb(232_185_79/0.6)]" />
          عروض التصوير
          <span aria-hidden="true" className="hidden h-8 w-px bg-ivory/40 sm:block" />
        </p>
        {/* The visible offer is announced only when the visitor moves to it, never by the timer. */}
        <div className="grid w-full min-w-0 flex-1 overflow-hidden" aria-live="off">
          {leaving !== null && leaving !== at ? slide(leaving, false) : null}
          {slide(at, true)}
        </div>
      </div>
    </section>
  );
}
