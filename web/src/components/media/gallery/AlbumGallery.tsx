"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lightbox, type LightboxItem } from "./Lightbox";

export type AlbumGalleryPhoto = { id: string; thumb: string; display: string; original?: string; width: number | null; height: number | null; alt: string };

/** Selection mode of the grid (public album page): a click picks the photo instead of opening it. */
export type GallerySelection = { selected: ReadonlySet<string>; onToggle: (id: string) => void };

/** Tiles added per step in a big album. */
const STEP = 60;

/** Waits before each automatic retry of a thumbnail that failed to load. */
const RETRY_MS = [1500, 4000, 9000];

function Thumb({ p, index, onOpen, selection }: { p: AlbumGalleryPhoto; index: number; onOpen: () => void; selection?: GallerySelection }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);
  // A busy server or a weak phone signal can fail one thumbnail among hundreds (seen in the «الأشخاص» tab, where
  // many tiles load at once). Retry it by itself a few times, then try the display copy, before showing the error.
  const src = attempt === 0 ? p.thumb : attempt <= RETRY_MS.length ? `${p.thumb}?r=${attempt}` : p.display;
  function failed() {
    if (attempt > RETRY_MS.length) return setState("error");
    window.setTimeout(() => setAttempt((a) => a + 1), RETRY_MS[attempt] ?? 0);
  }
  // An image decoded before hydration never fires onLoad: settle from the element itself.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete) {
      if (img.naturalWidth > 0) setState("ready");
      else setAttempt(1);
    }
  }, []);
  // The tile keeps the photo's own aspect ratio (portrait stays portrait, landscape stays landscape).
  const ratio = p.width && p.height ? `${p.width} / ${p.height}` : "4 / 3";
  const picked = selection ? selection.selected.has(p.id) : false;
  return (
    <button
      type="button"
      // Safari does not focus a button on click: focus it first, so the viewer returns focus here when it closes
      onClick={(e) => {
        e.currentTarget.focus();
        if (selection) selection.onToggle(p.id);
        else onOpen();
      }}
      aria-haspopup={selection ? undefined : "dialog"}
      aria-pressed={selection ? picked : undefined}
      aria-label={`${selection ? "تحديد الصورة" : "عرض الصورة"} ${index + 1}${p.alt ? `: ${p.alt}` : ""}`}
      data-album-photo={p.id}
      data-selected={selection ? (picked ? "1" : "0") : undefined}
      className={`group relative block w-full overflow-hidden bg-night-2 [&_img]:transition-[opacity,transform] [&_img]:duration-[600ms] hover:[&_img]:scale-[1.03] motion-reduce:hover:[&_img]:scale-100 ${
        picked ? "outline-2 -outline-offset-2 outline-gold" : ""
      }`}
      style={{ aspectRatio: ratio }}
    >
      {state === "error" ? (
        <span data-photo-error className="absolute inset-0 grid place-items-center p-2 text-center text-sm text-ivory-muted">
          تعذّر تحميل الصورة
        </span>
      ) : (
        // Gated same-origin bytes (/p route): plain <img>, lazy, whole image (contain, never cropped), fades in.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          key={attempt}
          src={src}
          alt=""
          width={p.width ?? undefined}
          height={p.height ?? undefined}
          loading={index < 6 ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setState("ready")}
          onError={failed}
          className={`absolute inset-0 size-full object-contain transition-opacity duration-500 motion-reduce:transition-none ${
            state === "ready" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      {state === "loading" ? <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-surface" /> : null}
      {selection ? (
        // the state is not colour alone: a filled gold badge with a check, or an empty ring
        <span
          aria-hidden="true"
          className={`absolute start-2 top-2 grid size-7 place-items-center rounded-full border-2 ${
            picked ? "border-gold bg-gold text-ink" : "border-ivory/90 bg-night-deep/55 text-transparent"
          }`}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      ) : null}
    </button>
  );
}

/* v2: the album actions are gold text links («عرض الشرائح», «مشاركة»). */
const actionCls = "inline-flex min-h-11 items-center gap-2 border-0 bg-transparent p-0 text-base font-medium no-underline transition-colors";

function ShareButton({ title }: { title: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function share() {
    const url = window.location.href.split("?")[0];
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMsg("تم نسخ رابط الألبوم");
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setMsg("تعذّر النسخ، انسخ الرابط من شريط العنوان");
    }
    window.setTimeout(() => setMsg(null), 3000);
  }
  return (
    <>
      <button type="button" onClick={share} data-album-share className={`${actionCls} text-gold hover:text-gold-press`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
        </svg>
        مشاركة
      </button>
      <span role="status" className="text-sm text-ivory-muted">
        {msg}
      </span>
    </>
  );
}

export const SLIDESHOW_EVENT = "album:slideshow";

/**
 * Album actions (back, slideshow, share). Rendered by AlbumGallery itself by default, or placed elsewhere (the public
 * album page puts it inside the hero so the photos start higher) — it then opens the gallery's slideshow through a
 * window event, so both stay server-rendered with no layout shift.
 */
export function AlbumActions({ backHref, title, canSlideshow, onSlideshow, className = "" }: { backHref?: string; title: string; canSlideshow: boolean; onSlideshow?: () => void; className?: string }) {
  return (
    <div data-album-actions className={`flex flex-wrap items-center justify-center gap-3 ${className}`}>
      {backHref ? (
        <Link href={backHref} title="العودة للألبومات" className={`${actionCls} max-sm:px-3 border-ivory/40 text-ivory hover:border-gold hover:text-gold`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            {/* Points to the reading-start side (right in RTL) */}
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
          {/* Phones: icon only (the breadcrumb right above offers the same link) so all actions fit one row. */}
          <span className="max-sm:sr-only">العودة للألبومات</span>
        </Link>
      ) : null}
      {canSlideshow ? (
        <button
          type="button"
          aria-haspopup="dialog"
          data-album-slideshow
          onClick={() => (onSlideshow ? onSlideshow() : window.dispatchEvent(new Event(SLIDESHOW_EVENT)))}
          className={`${actionCls} text-gold hover:text-gold-press`}
        >
                    عرض الشرائح
        </button>
      ) : null}
      <ShareButton title={title} />
    </div>
  );
}

/**
 * Album view: actions (back, slideshow, share — unless `actions={false}`, when <AlbumActions> is rendered elsewhere),
 * a masonry grid (CSS columns) where every tile keeps the photo's own ratio and shows it whole (contain; watermark
 * visible), and a fullscreen lightbox (the original directly; display copy only if the original cannot be shown) with source credit and an optional slideshow.
 * Props: photos, albumTitle, sourceLabel, sourceUrl, backHref? (shows «العودة للألبومات» when set), actions?,
 * selection? (while set, a click picks a photo instead of opening it), viewerActions? (extra controls in the viewer
 * for the photo on screen, e.g. «تنزيل»).
 */
export function AlbumGallery({
  photos,
  albumTitle,
  sourceLabel,
  sourceUrl,
  backHref,
  actions = true,
  selection,
  viewerActions,
}: {
  photos: AlbumGalleryPhoto[];
  albumTitle: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  backHref?: string;
  actions?: boolean;
  selection?: GallerySelection;
  viewerActions?: (photo: AlbumGalleryPhoto, index: number) => ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [slideshow, setSlideshow] = useState(false);
  const startSlideshow = () => {
    setSlideshow(true);
    setOpen(0);
  };
  useEffect(() => {
    if (actions) return;
    const on = () => startSlideshow();
    window.addEventListener(SLIDESHOW_EVENT, on);
    return () => window.removeEventListener(SLIDESHOW_EVENT, on);
  }, [actions]);
  // Big albums (1000+ photos) render in steps: the first STEP tiles, then more as the visitor nears the end of
  // the grid, so a phone never builds thousands of tiles at once. The viewer still walks the whole album.
  const [shown, setShown] = useState(STEP);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el || shown >= photos.length) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setShown((n) => n + STEP), { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, photos.length]);
  // Moving through the viewer past the rendered tiles adds them, so focus can return to the photo on close.
  const visible = open !== null && open >= shown ? Math.ceil((open + 1) / STEP) * STEP : shown;
  const items: LightboxItem[] = photos.map((p) => ({ id: p.id, src: p.original ?? p.display, fallbackSrc: p.original ? p.display : null, width: p.width, height: p.height, alt: p.alt || albumTitle }));
  const current = open !== null ? photos[open] : null;
  const credit = sourceLabel ? (
    <span data-lightbox-credit>
      المصدر:{" "}
      {sourceUrl ? (
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-ivory underline underline-offset-4 hover:decoration-gold">
          {sourceLabel}
        </a>
      ) : (
        sourceLabel
      )}
    </span>
  ) : null;
  return (
    <>
      {actions ? <AlbumActions backHref={backHref} title={albumTitle} canSlideshow={photos.length > 1} onSlideshow={startSlideshow} className="mb-8" /> : null}

      <ul data-photo-grid className="m-0 list-none columns-2 gap-3.5 p-0 sm:columns-3 lg:columns-4 lg:gap-4">
        {photos.slice(0, visible).map((p, i) => (
          <li key={p.id} className="mb-3.5 break-inside-avoid lg:mb-4">
            <Thumb
              p={p}
              index={i}
              selection={selection}
              onOpen={() => {
                setSlideshow(false);
                setOpen(i);
              }}
            />
          </li>
        ))}
      </ul>
      {visible < photos.length ? (
        <div ref={more} className="mt-4 text-center">
          <button type="button" onClick={() => setShown(visible + STEP)} className="inline-flex min-h-11 items-center px-4 text-sm font-medium text-gold underline-offset-4 hover:underline">
            عرض المزيد ({photos.length - visible})
          </button>
        </div>
      ) : null}
      {open !== null && current ? (
        <Lightbox
          items={items}
          index={open}
          onIndexChange={setOpen}
          fallbackFocus={(it) => document.querySelector<HTMLElement>(`[data-album-photo="${CSS.escape(it.id)}"]`)}
          onClose={() => setOpen(null)}
          slideshow={slideshow}
          actions={viewerActions ? viewerActions(current, open) : undefined}
          label={`صور: ${albumTitle}`}
          footer={
            <div className="flex flex-col items-center gap-1">
              {current.alt ? <p data-lightbox-alt className="text-ivory/90">{current.alt}</p> : null}
              {credit}
            </div>
          }
        />
      ) : null}
    </>
  );
}
