"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Downloads a selection of album photos as ZIP parts (features/album-download/server.ts).
 *
 * Nothing is assembled in the page: each part is a normal browser download, streamed by the server straight to the
 * visitor's disk. This hook only starts the parts one after another and follows the job's progress:
 *   POST /api/album-download → { id, total }
 *   click a hidden <a download> on /api/album-download/<id>/part, then poll /api/album-download/<id>
 *     streaming → show progress;  ready → start the next part;  done → finished;  failed → offer «أعد المحاولة»
 */
export type ZipState =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "downloading"; sent: number; total: number; part: number }
  | { phase: "done"; total: number; parts: number; skipped: number }
  | { phase: "error"; message: string; retry: boolean };

type Status = { status: "ready" | "streaming" | "done" | "failed"; total: number; sent: number; part: number; skipped: number };

const POLL_MS = 1200;
/** A started part must show up in the job within this time, or the download did not begin. */
const CLAIM_WAIT_MS = 20_000;

export const ZIP_MESSAGES = {
  rate: "طلبات تنزيل كثيرة من جهازك. حاول مرة أخرى بعد قليل.",
  gone: "هذه الصور لم تعد متاحة للتنزيل. حدّث الصفحة وحاول من جديد.",
  start: "تعذّر بدء التنزيل. تحقق من الاتصال وحاول مرة أخرى.",
  part: "انقطع التنزيل قبل أن يكتمل. أعد المحاولة ليُستكمل من حيث توقف.",
  expired: "انتهت صلاحية طلب التنزيل. ابدأ التنزيل من جديد.",
} as const;

function clickDownload(href: string, filename?: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename ?? "";
  a.rel = "noopener";
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
}

/** One photo: the browser saves the published display copy directly, under a readable name. */
export function downloadPhoto(href: string, filename: string) {
  clickDownload(href, filename);
}

export function useZipDownload(albumSlug: string) {
  const [state, setState] = useState<ZipState>({ phase: "idle" });
  const run = useRef(0);
  const job = useRef<string | null>(null);

  useEffect(() => () => void run.current++, []); // leaving the page stops the polling (a running part still finishes)

  const follow = useCallback(async (id: string, token: number, resume = false) => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const read = async (): Promise<Status | "gone" | null> => {
      try {
        const r = await fetch(`/api/album-download/${id}`, { cache: "no-store" });
        if (r.status === 404) return "gone";
        return r.ok ? ((await r.json()) as Status) : null;
      } catch {
        return null;
      }
    };
    let misses = 0;
    let resuming = resume; // «أعد المحاولة»: a failed part may be requested again, once
    for (;;) {
      const s = await read();
      if (run.current !== token) return;
      if (s === "gone") return setState({ phase: "error", message: ZIP_MESSAGES.expired, retry: false });
      if (!s) {
        if (++misses > 8) return setState({ phase: "error", message: ZIP_MESSAGES.part, retry: true });
        await sleep(POLL_MS);
        continue;
      }
      misses = 0;
      if (s.status === "done") return setState({ phase: "done", total: s.total, parts: s.part, skipped: s.skipped });
      if (s.status === "failed" && !resuming) return setState({ phase: "error", message: ZIP_MESSAGES.part, retry: true });
      if (s.status === "ready" || s.status === "failed") {
        resuming = false;
        // start the next part and wait until the server has taken it (so it is never requested twice)
        const expected = s.part + 1;
        clickDownload(`/api/album-download/${id}/part`);
        setState({ phase: "downloading", sent: s.sent, total: s.total, part: expected });
        const until = Date.now() + CLAIM_WAIT_MS;
        for (;;) {
          await sleep(POLL_MS);
          if (run.current !== token) return;
          const n = await read();
          if (run.current !== token) return;
          if (n === "gone") return setState({ phase: "error", message: ZIP_MESSAGES.expired, retry: false });
          if (n && n.part >= expected) break;
          if (Date.now() > until) return setState({ phase: "error", message: ZIP_MESSAGES.part, retry: true });
        }
        continue;
      }
      setState({ phase: "downloading", sent: s.sent, total: s.total, part: s.part });
      await sleep(POLL_MS);
    }
  }, []);

  const start = useCallback(
    async (ids: string[]) => {
      const token = ++run.current;
      job.current = null;
      setState({ phase: "starting" });
      try {
        const r = await fetch("/api/album-download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ album: albumSlug, ids }),
        });
        if (run.current !== token) return;
        if (!r.ok) {
          const message = r.status === 429 ? ZIP_MESSAGES.rate : r.status === 404 ? ZIP_MESSAGES.gone : ZIP_MESSAGES.start;
          return setState({ phase: "error", message, retry: false });
        }
        const { id, total } = (await r.json()) as { id: string; total: number };
        if (run.current !== token) return;
        job.current = id;
        setState({ phase: "downloading", sent: 0, total, part: 1 });
        await follow(id, token);
      } catch {
        if (run.current === token) setState({ phase: "error", message: ZIP_MESSAGES.start, retry: false });
      }
    },
    [albumSlug, follow],
  );

  /** After a part failed: the job continues from the first photo of that part. */
  const retry = useCallback(async () => {
    const id = job.current;
    if (!id) return;
    const token = ++run.current;
    setState({ phase: "starting" });
    await follow(id, token, true);
  }, [follow]);

  const reset = useCallback(() => {
    run.current++;
    job.current = null;
    setState({ phase: "idle" });
  }, []);

  return { state, start, retry, reset };
}
