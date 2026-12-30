"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { matchesSearch } from "@/features/public-content/search-text";

/**
 * Search and year filter over the server-rendered album grid: each card's <li data-search data-year> is shown or
 * hidden in place, so the list stays cached and the cards stay server components. «ابحث عن مناسبتك» on the home
 * page links here with ?q=.
 */
export function AlbumFilter({
  years,
  children,
}: {
  years: string[];
  children: ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [year, setYear] = useState("");
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("q");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address bar after hydration
    if (fromUrl) setQ(fromUrl.slice(0, 80));
  }, []);

  useEffect(() => {
    const items =
      box.current?.querySelectorAll<HTMLElement>("li[data-search]") ?? [];
    let n = 0;
    items.forEach((li) => {
      const ok =
        matchesSearch(li.dataset.search ?? "", q) &&
        (!year || li.dataset.year === year);
      li.hidden = !ok;
      if (ok) n++;
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the count comes from the DOM just filtered
    setShown(q || year ? n : null);
  }, [q, year]);

  const field =
    "min-h-11 rounded-sm border border-hairline bg-surface px-3 text-base text-ivory placeholder:text-ivory-muted focus:border-gold focus:outline-none";
  return (
    <div ref={box}>
      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        className="mt-8 flex flex-wrap items-end gap-3"
      >
        <label
          htmlFor={`${id}-q`}
          className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-sm text-ivory-muted"
        >
          ابحث عن مناسبتك
          <input
            id={`${id}-q`}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="اسم العريس، البلدة، نوع المناسبة…"
            className={field}
          />
        </label>
        {years.length > 1 ? (
          <label
            htmlFor={`${id}-y`}
            className="flex flex-col gap-1 text-sm text-ivory-muted"
          >
            السنة
            <select
              id={`${id}-y`}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className={field}
            >
              <option value="">كل السنوات</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </form>
      <p role="status" className="mt-3 min-h-6 text-sm text-ivory-muted">
        {shown === null
          ? ""
          : shown
            ? `${shown} ألبوم`
            : "لا توجد ألبومات مطابقة. جرّب كلمة أخرى."}
      </p>
      {children}
    </div>
  );
}
