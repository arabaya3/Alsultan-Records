"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Saves published album photos to the visitor's device as separate image files — never a ZIP or PDF — under the
 * photo's number in the album («1.jpg», «2.jpg» …, owner 2026-12-20).
 *
 * Each photo is the uploaded ORIGINAL (`/p/<id>/original`, unchanged, full size); only when the original cannot be
 * served (a RAW/HEIC original, or one kept where the public route cannot read it) the display copy is used instead.
 *
 * - iPhone / iPad: the files go to the share sheet, whose «حفظ الصور / Save Images» puts them in the Photos app
 *   (a plain download on iOS lands in Files, not Photos). The sheet needs a fresh tap, and the files must be fetched
 *   first: if the browser refuses to open it after the fetch, the visitor gets a «حفظ في الصور» button that opens it
 *   on the next tap. Large selections are shared in batches of SHARE_BATCH so the phone does not run out of memory.
 * - Android and computers: each photo is saved as a normal download, one after another; on Android, downloaded
 *   images appear in the gallery (Photos / Gallery → Downloads).
 */
export type SaveItem = { id: string; original?: string | null; display: string; position: number };

export type SaveState =
  | { phase: "idle" }
  | { phase: "preparing"; done: number; total: number }
  | { phase: "share"; batch: number; batches: number; count: number }
  | { phase: "done"; count: number; skipped: number }
  | { phase: "error"; message: string };

const SHARE_BATCH = 20;
const DOWNLOAD_GAP_MS = 350;

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

export const SAVE_MESSAGES = {
  failed: "تعذّر تحميل الصور. تحقق من الاتصال وحاول مرة أخرى.",
  share: "تعذّر فتح نافذة الحفظ. اضغط «حفظ في الصور» مرة أخرى.",
} as const;

/** iPhone, iPod, and iPad (iPadOS reports itself as a Mac with touch). */
export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** A phone or tablet: photos go to the device one by one, never as a ZIP. */
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return isIOS() || /Android|Mobi/i.test(navigator.userAgent);
}

async function fetchImage(href: string, signal: AbortSignal): Promise<Blob | null> {
  try {
    const r = await fetch(href, { signal, credentials: "same-origin" });
    if (!r.ok) return null;
    const blob = await r.blob();
    return /^image\//.test(blob.type) ? blob : null;
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    return null;
  }
}

/** The original, or the display copy if the original cannot be served. */
async function fetchPhoto(item: SaveItem, signal: AbortSignal): Promise<File | null> {
  const blob = (item.original ? await fetchImage(item.original, signal) : null) ?? (await fetchImage(item.display, signal));
  if (!blob) return null;
  const type = blob.type.split(";")[0].trim().toLowerCase();
  return new File([blob], `${item.position}.${EXT[type] ?? "jpg"}`, { type });
}

function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const canShareFiles = (files: File[]) => {
  try {
    return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files });
  } catch {
    return false;
  }
};

export function useDeviceSave() {
  const [state, setState] = useState<SaveState>({ phase: "idle" });
  const run = useRef(0);
  const abort = useRef<AbortController | null>(null);
  // iOS: what is left to share, batch by batch
  const pending = useRef<{ batches: File[][]; index: number; skipped: number; count: number } | null>(null);

  useEffect(
    () => () => {
      run.current++;
      abort.current?.abort();
    },
    [],
  );

  const reset = useCallback(() => {
    run.current++;
    abort.current?.abort();
    abort.current = null;
    pending.current = null;
    setState({ phase: "idle" });
  }, []);

  /** Opens the share sheet for the next batch (must run inside a tap). */
  const shareNext = useCallback(async () => {
    const p = pending.current;
    if (!p) return;
    const files = p.batches[p.index];
    try {
      await navigator.share({ files });
    } catch {
      // Closed by the visitor (AbortError), or no tap left after fetching (NotAllowedError): the same batch stays
      // ready and «حفظ في الصور» opens the sheet on the next tap.
      return setState({ phase: "share", batch: p.index + 1, batches: p.batches.length, count: files.length });
    }
    p.index++;
    if (p.index >= p.batches.length) {
      pending.current = null;
      setState({ phase: "done", count: p.count, skipped: p.skipped });
    } else {
      setState({ phase: "share", batch: p.index + 1, batches: p.batches.length, count: p.batches[p.index].length });
    }
  }, []);

  const save = useCallback(
    async (items: SaveItem[]) => {
      if (!items.length) return;
      const token = ++run.current;
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      pending.current = null;
      const ios = isIOS();
      const files: File[] = [];
      let skipped = 0;
      setState({ phase: "preparing", done: 0, total: items.length });
      try {
        for (let i = 0; i < items.length; i++) {
          const f = await fetchPhoto(items[i], ctrl.signal);
          if (run.current !== token) return;
          if (!f) skipped++;
          else if (ios) files.push(f);
          else {
            saveFile(f);
            files.push(f);
            if (i < items.length - 1) await new Promise((r) => setTimeout(r, DOWNLOAD_GAP_MS));
          }
          if (run.current !== token) return;
          setState({ phase: "preparing", done: i + 1, total: items.length });
        }
      } catch {
        if (run.current === token) setState({ phase: "error", message: SAVE_MESSAGES.failed });
        return;
      }
      if (!files.length) return setState({ phase: "error", message: SAVE_MESSAGES.failed });
      if (!ios || !canShareFiles(files.slice(0, 1))) {
        // iOS without file sharing (very old Safari): fall back to downloads, which go to Files.
        if (ios) for (const f of files) saveFile(f);
        return setState({ phase: "done", count: files.length, skipped });
      }
      const batches: File[][] = [];
      for (let i = 0; i < files.length; i += SHARE_BATCH) batches.push(files.slice(i, i + SHARE_BATCH));
      pending.current = { batches, index: 0, skipped, count: files.length };
      // Try right away; if the tap has expired, the «حفظ في الصور» button takes the next one.
      await shareNext();
    },
    [shareNext],
  );

  return { state, save, shareNext, reset };
}
