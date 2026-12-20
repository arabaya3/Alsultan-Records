"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, useLayoutEffect } from "react";

/** `fullSrc`: optional full-quality file (the album original). Loaded only for the photo on screen, after `src` has
 *  shown, and laid over it once it arrives; if it fails or is not viewable, `src` simply stays. */
export type LightboxItem = { id: string; src: string | null; fullSrc?: string | null; width: number | null; height: number | null; alt: string };

const SLIDE_MS = 4000;
const CLOSE_MS = 200;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Fullscreen image viewer (dark, whole image with object-contain — never cropped or stretched).
 * - Keyboard: Esc closes; ←/→ follow reading direction (in RTL, ← = next, → = previous).
 * - Touch: horizontal swipe, mirrored for RTL.
 * - Focus is trapped inside the dialog and returned to the opener on close.
 * - Smooth open (CSS @starting-style), fade between photos and a short fade-out on close; all of it is
 *   neutralized by prefers-reduced-motion (globals.css + the close delay is skipped).
 * - Optional slideshow (`slideshow` starts it playing; a toggle is always shown when there is >1 item).
 * - Loading shows a visible «جارِ تحميل الصورة…» status; a failed photo shows an error with «إعادة المحاولة» (a fresh
 *   request), never a blank frame. A late load/error event of a photo that is no longer shown is ignored.
 * - Only the previous and next photos are preloaded (display variant), never the whole album.
 * - If the opener is gone when the viewer closes, focus goes to `fallbackFocus()` or the page's <main>.
 * - Back (phone back button / browser Back) closes the viewer instead of leaving the page: opening pushes a history
 *   entry (same URL), Back pops it; closing any other way removes that entry again.
 */
export function Lightbox({
  items,
  index,
  onIndexChange,
  onClose,
  actions,
  status,
  label = "عارض الصور",
  footer,
  slideshow = false,
  fallbackFocus,
}: {
  /** Where focus goes on close when the opener no longer exists (e.g. the grid item of the current photo). */
  fallbackFocus?: (item: LightboxItem) => HTMLElement | null;
  /** Shown under the image (e.g. alt text + source credit). */
  footer?: ReactNode;
  items: LightboxItem[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
  /** Extra controls (e.g. select toggle) for the current item. */
  actions?: ReactNode;
  /** Shown instead of the image while loading / on error. */
  status?: "loading" | "error" | "ready";
  label?: string;
  /** Start in slideshow mode (auto-advance every 4 s, loops). */
  slideshow?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const item = items[index];
  const count = items.length;
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const [fullLoaded, setFullLoaded] = useState<Set<string>>(() => new Set());
  const [fullFailed, setFullFailed] = useState<Set<string>>(() => new Set());
  // Retry count per photo: a retry bumps it, which remounts the <img> with a cache-busting query (a new request).
  const [attempt, setAttempt] = useState<Record<string, number>>({});
  const currentToken = useRef("");
  const preloads = useRef(new Map<string, HTMLImageElement>());
  // Latest values for the unmount cleanup (it would otherwise see the values of its first render).
  const itemsRef = useRef(items);
  const indexRef = useRef(index);
  const fallbackFocusRef = useRef(fallbackFocus);
  useEffect(() => {
    itemsRef.current = items;
    indexRef.current = index;
    fallbackFocusRef.current = fallbackFocus;
  });
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    let popped = false;
    window.history.pushState({ ...(window.history.state ?? {}), __lightbox: true }, "");
    const onPop = () => {
      popped = true;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && window.history.state?.__lightbox) window.history.back();
    };
  }, []);
  const [playing, setPlaying] = useState(slideshow && count > 1);
  const [closing, setClosing] = useState(false);

  const go = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next >= 0 && next < count) onIndexChange(next);
    },
    [index, count, onIndexChange],
  );

  const close = useCallback(() => {
    if (closing) return;
    if (reducedMotion()) return onClose();
    setClosing(true);
    window.setTimeout(onClose, CLOSE_MS);
  }, [closing, onClose]);

  const isRtl = () => (typeof document !== "undefined" ? document.dir || document.documentElement.dir : "rtl") === "rtl";

  useEffect(() => {
    openerRef.current = document.activeElement;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      const opener = openerRef.current as HTMLElement | null;
      if (opener && opener.isConnected && opener !== document.body && typeof opener.focus === "function") return opener.focus();
      // The opener is gone (re-rendered list, removed card…): a sensible place instead of <body>.
      const shown = itemsRef.current[indexRef.current];
      const target = (shown && fallbackFocusRef.current?.(shown)) || document.querySelector<HTMLElement>("main");
      if (target) {
        if (target.tagName === "MAIN" && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus();
      }
    };
  }, []);

  // A control that held focus can disappear or become disabled when the photo changes («التالي» on the last photo):
  // the browser then drops focus to <body> and Esc and the arrows stop working. Bring it back into the dialog.
  useEffect(() => {
    // either the element is still "focused" but disabled, or the browser has already moved focus out
    const restore = () => {
      const el = document.activeElement as (HTMLElement & { disabled?: boolean }) | null;
      if (dialogRef.current && (!el || !dialogRef.current.contains(el) || el.disabled === true)) closeRef.current?.focus();
    };
    restore();
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(restore);
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [index]);

  // Preload only the neighbours of the current photo (display variant), so arrows feel instant without fetching the
  // whole album. Kept in a ref so the requests are not garbage-collected mid-flight.
  useEffect(() => {
    for (const n of [items[index + 1], items[index - 1]]) {
      if (!n?.src || preloads.current.has(n.id)) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = n.src;
      preloads.current.set(n.id, img);
    }
  }, [index, items]);

  // Slideshow: advance (looping) while playing; any manual navigation restarts the timer via `index`.
  useEffect(() => {
    if (!playing || count < 2) return;
    const t = window.setTimeout(() => onIndexChange(index + 1 < count ? index + 1 : 0), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [playing, index, count, onIndexChange]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const forwardKey = isRtl() ? "ArrowLeft" : "ArrowRight";
      go(e.key === forwardKey ? 1 : -1);
    } else if (e.key === "Tab") {
      const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!nodes?.length) return;
      const visible = Array.from(nodes).filter((n) => n.offsetParent !== null);
      const list = visible.length ? visible : Array.from(nodes);
      // Move focus ourselves (wrapping): Safari's default Tab skips links, so leaving it to the browser could step
      // past the last control and out of the dialog.
      e.preventDefault();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? (e.shiftKey ? list.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + list.length) % list.length;
      list[next].focus();
    }
  }

  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  }
  function onTouchEnd(e: React.TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
    // RTL: content flows right→left, so swiping right reveals the next item.
    const forward = isRtl() ? dx > 0 : dx < 0;
    go(forward ? 1 : -1);
  }

  // The photo currently shown: load/error events of any other <img> are stale and ignored.
  const token = item ? `${item.id}|${attempt[item.id] ?? 0}` : "";
  // layout effect: set before the browser can fire onLoad for a cached image (a passive effect may run later)
  useLayoutEffect(() => {
    currentToken.current = token;
  }, [token]);

  if (!item) return null;
  const tries = attempt[item.id] ?? 0;
  const src = item.src && tries ? `${item.src}${item.src.includes("?") ? "&" : "?"}r=${tries}` : item.src;
  const retry = () => {
    setFailed((s) => {
      const n = new Set(s);
      n.delete(item.id);
      return n;
    });
    setAttempt((a) => ({ ...a, [item.id]: (a[item.id] ?? 0) + 1 }));
    // The retry button is about to disappear: keep focus inside the dialog so Esc and the arrows keep working.
    closeRef.current?.focus();
  };
  const markLoaded = () => setLoaded((s) => (s.has(item.id) ? s : new Set(s).add(item.id)));
  const ratio = item.width && item.height ? `${item.width} / ${item.height}` : "3 / 2";
  const w = item.width && item.height ? item.width / item.height : 1.5;
  const navBtn =
    "absolute top-1/2 hidden size-[52px] -translate-y-1/2 place-items-center rounded-full border border-[rgb(236_226_208/0.3)] bg-transparent text-ivory transition-colors hover:border-gold hover:text-gold disabled:pointer-events-none disabled:opacity-30 md:grid";

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      data-state={closing ? "closing" : "open"}
      className={`fixed inset-0 z-[100] flex flex-col bg-[rgb(5_8_15/0.97)] text-ivory transition-opacity duration-200 ease-out starting:opacity-0 ${
        closing ? "opacity-0" : "opacity-100"
      }`}
      data-testid="lightbox"
    >
      <div className="flex items-center justify-between gap-4 px-4 py-3 md:px-6">
        <p className="text-sm tabular-nums text-ivory-muted" aria-live="polite">
          {index + 1} من {count}
        </p>
        <div className="flex items-center gap-2 sm:gap-3">
          {actions}
          {count > 1 ? (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-pressed={playing}
              data-lightbox-slideshow
              className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-hairline px-4 text-sm transition-colors hover:border-gold hover:text-gold"
            >
              {playing ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M7 5h3v14H7zM14 5h3v14h-3z" />
                </svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" />
                </svg>
              )}
              <span>{playing ? "إيقاف العرض" : "عرض الشرائح"}</span>
            </button>
          ) : null}
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            className="min-h-11 rounded-sm border border-hairline px-4 transition-colors hover:border-gold hover:text-gold"
          >
            إغلاق
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 md:px-20">
        <div
          className="relative max-h-full w-full"
          style={{ aspectRatio: ratio, maxWidth: `min(100%, calc((100dvh - 9rem) * ${w.toFixed(4)}))` }}
        >
          {status === "error" || failed.has(item.id) || (!item.src && status !== "loading") ? (
            <div role="alert" data-lightbox-error className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-sm bg-surface p-4 text-center text-ivory-muted">
              <p>تعذّر عرض هذه الصورة الآن.</p>
              {item.src ? (
                <button
                  type="button"
                  onClick={retry}
                  data-lightbox-retry
                  className="min-h-11 rounded-sm border border-gold px-5 text-ivory transition-colors hover:bg-gold hover:text-ink focus-visible:bg-gold focus-visible:text-ink"
                >
                  إعادة المحاولة
                </button>
              ) : null}
            </div>
          ) : src ? (
            <>
              {!loaded.has(item.id) ? (
                <div role="status" data-lightbox-loading className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-sm bg-surface text-sm text-ivory-muted">
                  <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-hairline border-t-gold motion-reduce:animate-none" />
                  <span>جارِ تحميل الصورة…</span>
                </div>
              ) : null}
              {/* Gated display variant first (fast), then the original over it when `fullSrc` is set: whole image (contain). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={token}
                src={src}
                alt={item.alt}
                decoding="async"
                data-lightbox-image={item.id}
                ref={(el) => {
                  // Already in the browser cache (or finished before hydration): no load event will come.
                  if (el?.complete && el.naturalWidth > 0) markLoaded();
                }}
                onLoad={() => {
                  if (token === currentToken.current) markLoaded(); // ignore a photo we already navigated away from
                }}
                onError={() => {
                  if (token === currentToken.current) setFailed((s) => new Set(s).add(item.id));
                }}
                className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${loaded.has(item.id) ? "opacity-100" : "opacity-0"}`}
              />
              {item.fullSrc && loaded.has(item.id) && !fullFailed.has(item.id) ? (
                // Full-quality original over the display copy, only once it has fully arrived (owner, 2026-12-20).
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={`full-${item.id}`}
                  src={item.fullSrc}
                  alt=""
                  aria-hidden="true"
                  decoding="async"
                  data-lightbox-full={item.id}
                  ref={(el) => {
                    if (el?.complete && el.naturalWidth > 0 && !fullLoaded.has(item.id)) setFullLoaded((s) => new Set(s).add(item.id));
                  }}
                  onLoad={() => setFullLoaded((s) => new Set(s).add(item.id))}
                  onError={() => setFullFailed((s) => new Set(s).add(item.id))}
                  className={`pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${fullLoaded.has(item.id) ? "opacity-100" : "opacity-0"}`}
                />
              ) : null}
            </>
          ) : (
            <div role="status" className="absolute inset-0 animate-pulse rounded-sm bg-surface" aria-label="جارِ التحميل" />
          )}
        </div>

        <button type="button" onClick={() => go(-1)} disabled={index === 0} className={`${navBtn} start-3`} aria-label="الصورة السابقة">
          <span aria-hidden="true">→</span>
        </button>
        <button type="button" onClick={() => go(1)} disabled={index >= count - 1} className={`${navBtn} end-3`} aria-label="الصورة التالية">
          <span aria-hidden="true">←</span>
        </button>
      </div>
      {footer ? <div className="px-4 pb-4 text-center text-sm text-ivory-muted md:px-6">{footer}</div> : null}
    </div>
  );
}
