"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlbumGallery, SLIDESHOW_EVENT, type AlbumGalleryPhoto } from "./AlbumGallery";
import { arNum, photoCountLabel } from "./AlbumCard";
import { FaceAvatar, type FaceBox } from "./FaceAvatar";
import { useZipDownload } from "./useZipDownload";
import { isIOS, isMobileDevice, useDeviceSave, type SaveItem, type SaveState } from "./useDeviceSave";
import { SelfieSearch } from "./SelfieSearch";

/** A person published in this album; `name` is null when the studio did not name the group (features/public-content/gallery-queries.ts). */
export type AlbumPerson = { id: string; name: string | null; coverPhotoId: string | null; coverBox: FaceBox | null; photoIds: string[] };

type Tab = "all" | "people" | "selfie";
type View = { tab: Tab; person: string | null };

const selectedLabel = (n: number) =>
  n === 0 ? "لم تُحدَّد أي صورة" : n === 1 ? "صورة واحدة محددة" : n === 2 ? "صورتان محددتان" : n <= 10 ? `${arNum(n)} صور محددة` : `${arNum(n)} صورة محددة`;


function readView(people: AlbumPerson[]): View {
  const q = new URLSearchParams(window.location.search);
  const person = q.get("person");
  if (person && people.some((p) => p.id === person)) return { tab: "people", person };
  // ?selfie=1: the live-upload QR code opens «لاقي صوري»
  if (q.get("selfie") === "1" && people.length) return { tab: "selfie", person: null };
  return { tab: q.get("view") === "people" && people.length ? "people" : "all", person: null };
}

function writeView(v: View) {
  const url = new URL(window.location.href);
  url.searchParams.delete("view");
  url.searchParams.delete("person");
  url.searchParams.delete("selfie");
  if (v.person) url.searchParams.set("person", v.person);
  else if (v.tab === "people") url.searchParams.set("view", "people");
  else if (v.tab === "selfie") url.searchParams.set("selfie", "1");
  window.history.pushState(window.history.state, "", url);
}

const pill = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-5 text-base font-medium transition-colors";

/**
 * The public album's content: «كل الصور» / «الأشخاص» / «لاقي صوري» (only when the album has published people), a person's photos
 * with a way back, and «تحديد الصور» with a download bar.
 *
 * - The grid, the viewer and their behaviour are AlbumGallery's, unchanged; outside selection mode a click opens
 *   the photo as before.
 * - The view lives in the address (?view=people, ?person=<id>), so Back returns from a person to the album and a
 *   link to a person can be shared. It is read after hydration: the server always renders «كل الصور».
 * - Download (owner 2026-12-20): the uploaded original, full size, named by its number in the album («12.jpg»).
 *   On a phone the photos go to the device as separate images (iPhone: the share sheet's «حفظ الصور» puts them in
 *   Photos; Android: normal image downloads, shown in the gallery) — never a ZIP. One photo is saved the same way on
 *   a computer; several on a computer become a ZIP made by the server (useZipDownload).
 */
export function AlbumBrowser({
  photos,
  people,
  albumTitle,
  albumSlug,
  sourceLabel,
  sourceUrl,
}: {
  photos: AlbumGalleryPhoto[];
  people: AlbumPerson[];
  albumTitle: string;
  albumSlug: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
}) {
  const [view, setView] = useState<View>({ tab: "all", person: null });
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const zip = useZipDownload(albumSlug);
  const device = useDeviceSave();
  const uid = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const headRef = useRef<HTMLHeadingElement>(null);
  const pendingSlideshow = useRef(false);
  const moved = useRef(false);
  // «لاقي صوري»: the visitor's matches (photo ids, best first); null = not searched. Kept only in this page's memory.
  const [mine, setMine] = useState<string[] | null>(null);
  const mineRef = useRef<HTMLHeadingElement>(null);

  const byId = useMemo(() => new Map(photos.map((p, i) => [p.id, { photo: p, position: i + 1 }])), [photos]);
  // a person's photos, in album order, limited to what this page shows
  const visiblePeople = useMemo(
    () =>
      people
        .map((p) => {
          const own = new Set(p.photoIds);
          return { ...p, photos: photos.filter((x) => own.has(x.id)) };
        })
        .filter((p) => p.photos.length > 0),
    [people, photos],
  );
  const person = view.person ? (visiblePeople.find((p) => p.id === view.person) ?? null) : null;
  const minePhotos = useMemo(() => (mine ? mine.map((id) => byId.get(id)?.photo).filter((p): p is AlbumGalleryPhoto => !!p) : null), [mine, byId]);
  const shown = minePhotos ?? (person ? person.photos : view.tab === "all" ? photos : []);
  const selfieOpen = view.tab === "selfie" && !minePhotos;
  useEffect(() => {
    if (mine) mineRef.current?.focus();
  }, [mine]);

  useEffect(() => {
    const sync = () => setView(readView(people));
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [people]);

  const go = useCallback((v: View) => {
    moved.current = true;
    setMine(null);
    writeView(v);
    setView(v);
  }, []);

  // after the visitor changes the view, focus follows: the person's heading, or the tab that is now selected
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (view.person) headRef.current?.focus();
    else tabRefs.current[view.tab]?.focus();
  }, [view]);

  // «عرض الشرائح» lives in the page head and needs a grid: from the people list it starts on «كل الصور»
  useEffect(() => {
    const on = () => {
      if (view.tab !== "all" && !view.person) {
        pendingSlideshow.current = true;
        go({ tab: "all", person: null });
      }
    };
    window.addEventListener(SLIDESHOW_EVENT, on);
    return () => window.removeEventListener(SLIDESHOW_EVENT, on);
  }, [view, go]);
  useEffect(() => {
    if (pendingSlideshow.current && view.tab === "all") {
      pendingSlideshow.current = false;
      window.dispatchEvent(new Event(SLIDESHOW_EVENT));
    }
  }, [view]);

  const toggle = useCallback((id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);
  const allShown = shown.length > 0 && shown.every((p) => selected.has(p.id));
  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      for (const p of shown) {
        if (allShown) n.delete(p.id);
        else n.add(p.id);
      }
      return n;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
    zip.reset();
    device.reset();
  };

  const saveItem = (p: AlbumGalleryPhoto): SaveItem => ({ id: p.id, original: p.original, display: p.display, position: byId.get(p.id)?.position ?? 1 });
  const busy = zip.state.phase === "starting" || zip.state.phase === "downloading" || device.state.phase === "preparing";
  const download = () => {
    const ids = photos.filter((p) => selected.has(p.id)).map((p) => p.id); // album order
    if (!ids.length || busy) return;
    if (ids.length === 1 || isMobileDevice()) {
      zip.reset();
      void device.save(ids.map((id) => saveItem(byId.get(id)!.photo)));
      return;
    }
    device.reset();
    void zip.start(ids);
  };

  const tabs = [
    { key: "all" as const, label: "كل الصور" },
    { key: "people" as const, label: "الأشخاص" },
    { key: "selfie" as const, label: "لاقي صوري" },
  ];
  // RTL: ArrowLeft moves to the next tab, ArrowRight to the previous one
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.key === view.tab);
    const n = tabs.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : e.key === "ArrowLeft" ? (i + 1) % n : (i - 1 + n) % n;
    go({ tab: tabs[next].key, person: null });
  };
  const hasPeople = visiblePeople.length > 0;
  const panelId = `${uid}-panel`;
  const count = selected.size;

  return (
    <div data-album-browser data-view={person ? "person" : view.tab} className={selecting ? "pb-44 sm:pb-28" : undefined}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:mb-8">
        {hasPeople ? (
          <div role="tablist" aria-label="طريقة عرض الألبوم" onKeyDown={onTabKey} className="flex gap-7 border-b border-hairline">
            {tabs.map((t) => {
              const active = view.tab === t.key;
              return (
                <button
                  key={t.key}
                  ref={(el) => {
                    tabRefs.current[t.key] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${uid}-tab-${t.key}`}
                  aria-selected={active}
                  aria-controls={panelId}
                  tabIndex={active ? 0 : -1}
                  data-album-tab={t.key}
                  onClick={() => go({ tab: t.key, person: null })}
                  className={`-mb-px inline-flex min-h-11 items-center border-0 border-b-2 bg-transparent px-1 text-base font-medium transition-colors ${
                    active ? "border-gold text-gold" : "border-transparent text-ivory-muted hover:text-ivory"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        ) : (
          <span />
        )}
        {shown.length || selecting ? (
          <button
            type="button"
            aria-pressed={selecting}
            data-album-select
            onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
            className={`${pill} ${selecting ? "border-gold bg-gold/10 text-gold" : "border-gold/70 text-gold hover:border-gold hover:bg-gold/10"}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
              <path d="M8 12.5l3 3 5-6" />
            </svg>
            {selecting ? "إنهاء التحديد" : "تحديد الصور"}
          </button>
        ) : null}
      </div>

      <div id={panelId} role={hasPeople ? "tabpanel" : undefined} aria-labelledby={hasPeople ? `${uid}-tab-${view.tab}` : undefined}>
        {minePhotos ? (
          <div data-album-mine>
            <button
              type="button"
              data-album-mine-back
              onClick={() => go({ tab: "all", person: null })}
              className="inline-flex min-h-11 items-center gap-2 border-0 bg-transparent p-0 text-sm text-ivory-muted hover:text-gold"
            >
              → رجوع للألبوم
            </button>
            <h3 ref={mineRef} tabIndex={-1} className="m-0 mt-2 font-amiri text-[30px] leading-[1.3] font-bold outline-none md:text-[38px]">
              صورك في هذا الألبوم
            </h3>
            <p role="status" className="m-0 mt-1 mb-7 text-[15px] text-ivory-muted">
              {minePhotos.length ? photoCountLabel(minePhotos.length) : "ما لقينا صور إلك بهالألبوم. جرّب صورة أوضح لوجهك، أو تصفّح «الأشخاص»."}
            </p>
          </div>
        ) : person ? (
          <div data-album-person={person.id}>
            <button
              type="button"
              data-album-person-back
              onClick={() => go({ tab: "people", person: null })}
              className="inline-flex min-h-11 items-center gap-2 border-0 bg-transparent p-0 text-sm text-ivory-muted hover:text-gold"
            >
              → كل الأشخاص
            </button>
            <div className="mt-2 mb-7 flex items-center gap-4">
              <FaceAvatar
                src={person.coverPhotoId ? (byId.get(person.coverPhotoId)?.photo.display ?? null) : null}
                box={person.coverBox}
                width={person.coverPhotoId ? (byId.get(person.coverPhotoId)?.photo.width ?? null) : null}
                height={person.coverPhotoId ? (byId.get(person.coverPhotoId)?.photo.height ?? null) : null}
                size="4.5rem"
              />
              <div>
                <h3 ref={headRef} tabIndex={-1} className="m-0 font-amiri text-[30px] leading-[1.3] font-bold outline-none md:text-[38px]">
                  {person.name ? <>صور <bdi>{person.name}</bdi></> : "صور هذا الشخص"}
                </h3>
                <p className="m-0 mt-1 text-[15px] text-ivory-muted">{photoCountLabel(person.photos.length)}</p>
              </div>
            </div>
          </div>
        ) : null}

        {selfieOpen ? (
          <SelfieSearch
            inline
            albumSlug={albumSlug}
            scopeText="بهالألبوم"
            onResult={(albums) => setMine(albums.find((a) => a.slug === albumSlug)?.photos.map((p) => p.id) ?? [])}
          />
        ) : view.tab === "people" && !person && !minePhotos ? (
          <ul data-album-people className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-8 p-0 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {visiblePeople.map((p) => {
              const cover = p.coverPhotoId ? byId.get(p.coverPhotoId)?.photo : undefined;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    data-album-person-card={p.id}
                    aria-label={p.name ? undefined : `شخص بلا اسم، ${photoCountLabel(p.photos.length)}`}
                    onClick={() => go({ tab: "people", person: p.id })}
                    className="group flex w-full flex-col items-center gap-3 rounded-md border-0 bg-transparent p-2 text-center text-ivory"
                  >
                    <FaceAvatar
                      src={cover?.display ?? null}
                      box={p.coverBox}
                      width={cover?.width ?? null}
                      height={cover?.height ?? null}
                      size="6rem"
                      className="ring-1 ring-hairline-gold transition-shadow group-hover:ring-2 group-hover:ring-gold"
                    />
                    <span className="block">
                      {p.name ? (
                        <span className="block text-base font-medium group-hover:text-gold">
                          <bdi>{p.name}</bdi>
                        </span>
                      ) : null}
                      <span className="block text-sm text-ivory-muted">{photoCountLabel(p.photos.length)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <AlbumGallery
            key={minePhotos ? "mine" : person ? person.id : "all"}
            albumTitle={minePhotos ? albumTitle : person?.name ? `${albumTitle} — ${person.name}` : albumTitle}
            sourceLabel={sourceLabel}
            sourceUrl={sourceUrl}
            actions={false}
            photos={shown}
            selection={selecting ? { selected, onToggle: toggle } : undefined}
            viewerActions={(p) => <ViewerSave key={p.id} item={saveItem(p)} />}
          />
        )}
      </div>

      {selecting ? (
        <div
          role="region"
          aria-label="الصور المحددة"
          data-selection-bar
          className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline-gold bg-night-deep/95 pb-[env(safe-area-inset-bottom)] text-ivory backdrop-blur"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 lg:px-10">
            <p role="status" data-selection-count className="m-0 min-w-0 text-base font-medium tabular-nums">
              {selectedLabel(count)}
            </p>
            <label className={`inline-flex min-h-11 items-center gap-2 text-base ${shown.length ? "cursor-pointer" : "opacity-50"}`}>
              <input type="checkbox" data-select-all checked={allShown} disabled={!shown.length} onChange={toggleAll} className="size-5" />
              {person ? "تحديد كل صور هذا الشخص" : "تحديد الكل"}
            </label>
            <button
              type="button"
              data-selection-clear
              disabled={count === 0}
              onClick={() => {
                setSelected(new Set());
                zip.reset();
                device.reset();
              }}
              className="inline-flex min-h-11 items-center border-0 bg-transparent p-0 text-base text-ivory underline decoration-ivory/50 underline-offset-8 hover:text-gold disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
            >
              إلغاء التحديد
            </button>
            <button
              type="button"
              data-selection-download
              disabled={count === 0 || busy}
              onClick={download}
              className={`${pill} ms-auto border-gold bg-gold text-ink hover:bg-gold-press disabled:cursor-not-allowed disabled:border-ivory/25 disabled:bg-transparent disabled:text-ivory-muted max-sm:w-full`}
            >
              <DownloadIcon />
              {busy ? "جارٍ التنزيل…" : count > 1 && !isMobileDevice() ? "تنزيل المحدد (ZIP)" : "تنزيل المحدد"}
            </button>
            {device.state.phase === "share" ? (
              <button type="button" data-save-share onClick={() => void device.shareNext()} className={`${pill} border-gold text-gold hover:bg-gold hover:text-ink max-sm:w-full`}>
                {shareLabel(device.state)}
              </button>
            ) : null}
            {device.state.phase !== "idle" ? <DeviceSaveProgress state={device.state} /> : <DownloadProgress state={zip.state} onRetry={() => void zip.retry()} />}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const shareLabel = (s: Extract<SaveState, { phase: "share" }>) =>
  s.batches > 1 ? `حفظ في الصور (${arNum(s.batch)} من ${arNum(s.batches)})` : "حفظ في الصور";

/** Progress and result of saving photos to the device (useDeviceSave), one polite live region. */
function DeviceSaveProgress({ state }: { state: SaveState }) {
  let body = "";
  if (state.phase === "preparing") body = `جارٍ تحميل الصور بجودتها الأصلية… ${arNum(state.done)} من ${arNum(state.total)}`;
  else if (state.phase === "share") body = isIOS() ? "الصور جاهزة. اضغط «حفظ في الصور» ثم اختر «حفظ الصور»." : "";
  else if (state.phase === "done")
    body = `تم تنزيل ${photoCountLabel(state.count)}${state.skipped ? `، وتعذّر تنزيل ${photoCountLabel(state.skipped)}` : ""}.`;
  else if (state.phase === "error") body = state.message;
  return (
    <div role="status" aria-live="polite" data-save-state={state.phase} className="flex basis-full flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ivory-muted">
      <span className={state.phase === "error" ? "text-[#ffb4a8]" : undefined}>{body}</span>
    </div>
  );
}

/** «تنزيل» in the viewer: the photo on screen, original size, to the device (iPhone: to Photos). */
function ViewerSave({ item }: { item: SaveItem }) {
  const { state, save, shareNext } = useDeviceSave();
  const cls = "inline-flex min-h-11 items-center gap-2 rounded-sm border px-4 text-sm transition-colors";
  if (state.phase === "share")
    return (
      <button type="button" data-lightbox-save-share onClick={() => void shareNext()} className={`${cls} border-gold text-gold hover:bg-gold hover:text-ink`}>
        <DownloadIcon />
        <span>حفظ في الصور</span>
      </button>
    );
  const label = state.phase === "preparing" ? "جارٍ التحميل…" : state.phase === "done" ? "تم التنزيل" : state.phase === "error" ? "أعد المحاولة" : "تنزيل";
  return (
    <button
      type="button"
      data-lightbox-download
      disabled={state.phase === "preparing"}
      aria-busy={state.phase === "preparing"}
      title={state.phase === "error" ? state.message : undefined}
      onClick={() => void save([item])}
      className={`${cls} border-hairline text-ivory hover:border-gold hover:text-gold disabled:opacity-60`}
    >
      <DownloadIcon />
      <span aria-live="polite">{label}</span>
    </button>
  );
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" />
    </svg>
  );
}

/** Progress, result and failure of a ZIP download, announced to screen readers (one polite live region). */
function DownloadProgress({ state, onRetry }: { state: ReturnType<typeof useZipDownload>["state"]; onRetry: () => void }) {
  let body: React.ReactNode = null;
  if (state.phase === "starting") body = <span>جارٍ تجهيز التنزيل…</span>;
  else if (state.phase === "downloading") {
    const pct = state.total ? Math.min(100, Math.round((state.sent / state.total) * 100)) : 0;
    body = (
      <>
        <span className="tabular-nums">
          جارٍ التنزيل: {arNum(state.sent)} من {arNum(state.total)}
          {state.part > 1 ? ` (الملف ${arNum(state.part)})` : ""}
        </span>
        <span role="progressbar" aria-label="تقدّم التنزيل" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="block h-1.5 min-w-32 flex-1 overflow-hidden rounded-full bg-surface-2">
          <span className="block h-full bg-gold transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </span>
      </>
    );
  } else if (state.phase === "done") {
    const got = state.total - state.skipped;
    body = (
      <span data-download-done>
        اكتمل التنزيل: {photoCountLabel(got)}
        {state.parts > 1 ? ` في ${arNum(state.parts)} ملفات ZIP` : ""}.
        {state.skipped ? ` تعذّر تنزيل ${photoCountLabel(state.skipped)} لم تعد متاحة.` : ""}
      </span>
    );
  } else if (state.phase === "error") {
    body = (
      <>
        <span data-download-error className="text-[#ffb4a8]">
          {state.message}
        </span>
        {state.retry ? (
          <button type="button" data-download-retry onClick={onRetry} className={`${pill} min-h-10 border-ivory/55 px-4 text-sm text-ivory hover:border-gold hover:text-gold`}>
            أعد المحاولة
          </button>
        ) : null}
      </>
    );
  }
  return (
    <div role="status" aria-live="polite" data-download-state={state.phase} className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ivory-muted ${body ? "basis-full" : ""}`}>
      {body}
    </div>
  );
}
