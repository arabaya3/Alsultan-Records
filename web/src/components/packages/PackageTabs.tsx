"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type PackageTab = { key: string; label: string; count: number; panel: ReactNode };

/**
 * One package group at a time (WAI-ARIA tabs, automatic activation). Every panel is rendered on the server; the
 * inactive ones are `hidden`, so cards keep their ids and a link to /packages#<slug> opens the tab that holds the
 * package and scrolls to it (on load and on later hash changes). Keyboard: arrows move along the row in reading order
 * (RTL: ArrowLeft = next), Home/End jump to the ends; Tab leaves the row for the open panel.
 */
export function PackageTabs({ tabs }: { tabs: PackageTab[] }) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelsRef = useRef<HTMLDivElement>(null);

  const openHash = useCallback(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    const panel = target?.closest<HTMLElement>("[data-package-panel]");
    if (!target || !panel || !panelsRef.current?.contains(panel)) return;
    const i = Number(panel.dataset.packagePanel);
    setActive(i);
    // After the panel is shown: bring the card into view (the browser could not while it was hidden).
    requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
  }, []);

  useEffect(() => {
    openHash();
    window.addEventListener("hashchange", openHash);
    return () => window.removeEventListener("hashchange", openHash);
  }, [openHash]);

  const select = (i: number, focus: boolean) => {
    setActive(i);
    if (focus) tabRefs.current[i]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const last = tabs.length - 1;
    const next = (d: number) => (active + d + tabs.length) % tabs.length;
    let to: number | null = null;
    if (e.key === "ArrowLeft") to = next(rtl ? 1 : -1);
    else if (e.key === "ArrowRight") to = next(rtl ? -1 : 1);
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = last;
    if (to === null) return;
    e.preventDefault();
    select(to, true);
  };

  return (
    <>
      {/* v2: underline tabs with counts, in the dark page head (above the stone content). */}
      <div className="bg-night text-ivory">
        <div className="mx-auto w-full max-w-[1280px] px-5 lg:px-10">
          <div role="tablist" aria-label="أنواع البكجات" data-package-tabs className="v2-noscroll flex gap-6 overflow-x-auto whitespace-nowrap lg:gap-10">
            {tabs.map((t, i) => {
              const on = i === active;
              return (
                <button
                  key={t.key}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`pkg-tab-${i}`}
                  aria-selected={on}
                  aria-controls={`pkg-panel-${i}`}
                  tabIndex={on ? 0 : -1}
                  data-package-tab={t.label}
                  onClick={() => select(i, false)}
                  onKeyDown={onKey}
                  className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 pb-4 text-base font-medium whitespace-nowrap transition-colors lg:text-lg ${on ? "text-ivory" : "text-ivory-muted hover:text-ivory"}`}
                >
                  {t.label}
                  <span aria-hidden="true" className="text-sm text-ivory-muted">
                    {t.count}
                  </span>
                  <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 h-0.5 origin-right bg-gold transition-transform duration-[240ms] ${on ? "scale-x-100" : "scale-x-0"}`} />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div ref={panelsRef}>
        {tabs.map((t, i) => (
          <div
            key={t.key}
            role="tabpanel"
            id={`pkg-panel-${i}`}
            aria-labelledby={`pkg-tab-${i}`}
            data-package-panel={i}
            hidden={i !== active}
          >
            {t.panel}
          </div>
        ))}
      </div>
    </>
  );
}
