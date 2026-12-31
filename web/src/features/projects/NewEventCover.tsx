"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import { checkFile } from "./media-rules";
import { finalizeUpload, markUploadFailed, prepareUploads } from "./media-actions";
import { setEventCover } from "./actions";

/**
 * «صورة الغلاف» in «مناسبة جديدة» (owner request 2026-12-31). The event has no id before it is created, so the picked
 * file stays in the browser (never sent with the form) and the event page, opened by the create redirect with
 * `?cover=upload`, uploads it through the usual private media pipeline and sets it as the cover.
 * The file lives only in this module's memory: a full reload drops it, and only a fresh pick is used.
 */
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic";
const MAX_AGE_MS = 10 * 60 * 1000;
let pending: { file: File; at: number } | null = null;

export function NewEventCoverField() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  function onPick() {
    const file = inputRef.current?.files?.[0];
    setError("");
    pending = null;
    setPreview("");
    if (!file) return;
    const problem = !file.type.startsWith("image/") ? "اختر صورة (JPG أو PNG أو WebP أو AVIF أو HEIC)." : checkFile(file);
    if (problem) {
      setError(problem);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    pending = { file, at: Date.now() };
    setPreview(URL.createObjectURL(file));
  }

  function clear() {
    pending = null;
    setPreview("");
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-2" data-testid="new-event-cover">
      <label htmlFor="new-event-cover" className="block text-sm font-medium">
        صورة الغلاف <span className="font-normal text-adm-muted">(اختياري)</span>
      </label>
      {/* No `name`: the image is uploaded after the event is created, straight to private storage. */}
      <input
        ref={inputRef}
        id="new-event-cover"
        type="file"
        accept={IMAGE_ACCEPT}
        onChange={onPick}
        aria-describedby="new-event-cover-hint"
        data-testid="new-event-cover-input"
        className="block w-full text-sm"
      />
      {preview ? <input type="hidden" name="cover_pending" value="1" /> : null}
      <p id="new-event-cover-hint" className="text-[13px] text-adm-muted">
        تُرفع الصورة إلى التخزين الخاص بعد إنشاء المناسبة، وتظهر في لوحة التحكم فقط.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-adm-danger-text">
          {error}
        </p>
      ) : null}
      {preview ? (
        <div className="flex flex-wrap items-end gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
          <img src={preview} alt="معاينة صورة الغلاف" className="h-32 w-44 rounded-md border border-adm-ink/10 bg-adm-ground object-contain" />
          <button type="button" onClick={clear} className="min-h-11 rounded-sm px-3 text-sm underline underline-offset-4">
            إزالة الصورة
          </button>
        </div>
      ) : null}
    </div>
  );
}

type State = "idle" | "uploading" | "done" | "failed";

/** On the event page right after create: uploads the picked cover once, then drops `?cover=upload` from the URL. */
export function PendingCoverUpload({ eventId }: { eventId: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");
  const started = useRef(false);
  const wanted = search.get("cover") === "upload";

  useEffect(() => {
    if (!wanted || started.current) return;
    started.current = true;
    const item = pending;
    pending = null;
    if (!item || Date.now() - item.at > MAX_AGE_MS) {
      router.replace(pathname, { scroll: false });
      return;
    }
    const file = item.file;
    void (async () => {
      setState("uploading");
      const failed = (m: string) => {
        setState("failed");
        setMessage(m);
      };
      try {
        const prepared = await prepareUploads(eventId, [{ name: file.name, type: file.type, size: file.size }]);
        const it = prepared.items[0];
        if (!it || !it.ok) return failed(it?.message ?? prepared.message ?? "تعذّر تجهيز الرفع.");
        const up = await createClient().storage.from("private-media").uploadToSignedUrl(it.path, it.token, file, { contentType: file.type });
        if (up.error) {
          await markUploadFailed(it.assetId);
          return failed("انقطع رفع صورة الغلاف أو رُفض الملف.");
        }
        const fin = await finalizeUpload(it.assetId);
        if (!fin.ok) return failed(fin.message);
        const fd = new FormData();
        fd.set("id", eventId);
        fd.set("cover_media_id", it.assetId);
        const r = await setEventCover({ ok: true, message: "" }, fd);
        if (!r.ok) return failed(r.message);
        setState("done");
        setMessage("رُفعت صورة الغلاف وحُفظت.");
        router.replace(pathname, { scroll: false });
        router.refresh();
      } catch {
        failed("تعذّر رفع صورة الغلاف. يمكنك رفعها من قسم «صورة الغلاف».");
      }
    })();
  }, [wanted, eventId, pathname, router]);

  if (state === "idle") return null;
  return (
    <p
      role={state === "failed" ? "alert" : "status"}
      data-testid="pending-cover-upload"
      data-state={state}
      className={`mb-3 text-sm ${state === "failed" ? "text-adm-danger-text" : state === "done" ? "text-adm-pub" : "text-adm-muted"}`}
    >
      {state === "uploading" ? "جارٍ رفع صورة الغلاف…" : message}
    </p>
  );
}
