"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getUnfinishedPhotos, putPhotosFirst } from "./actions";
import { ALBUM_ACCEPT, ALBUM_IMAGE_MAX_BYTES, ALBUM_MAX_FILES_PER_PICK, ALBUM_RAW_MAX_BYTES, FORMATS, FORMAT_IDS, fmtMb, isAlbumFileName } from "./rules";
import { AlbumUploadQueue, type ItemState, type UploadItem } from "./upload-engine";
import { FilePicker } from "./FilePicker";
import { takeHandoff } from "./upload-handoff";
import { UPLOAD_BUSY_EVENT, type UploadBusyDetail } from "./upload-busy";

const LABEL: Record<ItemState, string> = {
  waiting: "في الانتظار",
  checking: "في الانتظار · فحص الملف",
  uploading: "جارٍ الرفع",
  processing: "جارٍ التجهيز",
  ready: "جاهز",
  failed: "فشل",
  skipped: "تم التخطي",
  canceled: "أُلغي",
};
const TONE: Partial<Record<ItemState, string>> = { failed: "text-adm-danger-text", ready: "text-adm-pub" };
const IMAGE_FORMATS = FORMAT_IDS.filter((f) => FORMATS[f].kind === "image").map((f) => FORMATS[f].label).join("، ");
const RAW_FORMATS = FORMAT_IDS.filter((f) => FORMATS[f].kind === "raw").map((f) => FORMATS[f].label.split(" ").pop()).join("، ");
/** A 5000-photo folder would make 5000 rows: the counts cover all, the list shows the first ones. */
const ROWS_SHOWN = 200;
const DONE: ItemState[] = ["ready", "failed", "skipped", "canceled"];
const mb = (b: number) => (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0);

/**
 * Album photo uploader (admin): pick or drop many photos; they upload straight to private storage, a few at a
 * time, resumable; the server prepares the web copies in the background and the grid fills in as they get ready.
 * Files handed over by «ألبوم جديد → إنشاء ورفع» start automatically.
 */
export function AlbumUploader({ albumId }: { albumId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const groomRef = useRef<HTMLInputElement>(null);
  // «اختر الصور التي تريد أن تظهر أولاً» (owner 2026-12-31, was «صور العريس»): keys of those files still moving;
  // when they all settle they are put at the album's start (remembered in the album: album_photos.leads_album).
  const groomKeys = useRef<string[]>([]);
  const [firstCount, setFirstCount] = useState(0);
  const [groomPending, setGroomPending] = useState(false);
  const [groomMsg, setGroomMsg] = useState("");
  // One queue per mounted editor (the album id is part of the route, so it never changes here).
  const [queue] = useState(() => new AlbumUploadQueue(albumId, setItems, () => router.refresh()));

  useEffect(() => {
    queue.attach(); // after a StrictMode/dev re-mount the same queue continues
    const handed = takeHandoff(albumId);
    if (handed.first.length) {
      groomKeys.current = [...groomKeys.current, ...queue.add(handed.first)];
      queueMicrotask(() => {
        setFirstCount((c) => c + handed.first.length);
        setGroomPending(true);
      });
    }
    if (handed.files.length) queue.add(handed.files);
    getUnfinishedPhotos(albumId)
      .then((list) => queue.addPrevious(list))
      .catch(() => undefined);
    return () => queue.dispose();
  }, [albumId, queue]);

  const busy = items.some((i) => i.state === "waiting" || i.state === "checking" || i.state === "uploading");
  // Leaving mid-upload stops the transfer (it can be resumed by choosing the same files again).
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  const settled = items.length > 0 && items.every((i) => ["ready", "failed", "skipped", "canceled"].includes(i.state));
  useEffect(() => {
    if (settled) router.refresh();
  }, [settled, router]);

  // «أولاً» batch settled: earlier leading photos, then this batch, lead the album; the rest keep their order.
  useEffect(() => {
    const keys = groomKeys.current;
    if (!keys.length) return;
    const mine = items.filter((i) => keys.includes(i.key));
    if (mine.length < keys.length || !mine.every((i) => DONE.includes(i.state))) return;
    groomKeys.current = [];
    const batch = keys.map((k) => mine.find((i) => i.key === k)).filter((i) => i && (i.state === "ready" || i.state === "skipped") && i.photoId).map((i) => i!.photoId!);
    const fail = "تعذّر وضع الصور المختارة أول الألبوم. رتّبها من «الترتيب».";
    void (batch.length ? putPhotosFirst(albumId, batch) : Promise.resolve(null))
      .then((r) => {
        setGroomPending(false);
        if (!r) return;
        if (!r.ok) return setGroomMsg(r.message ?? fail);
        setGroomMsg(r.message ?? "الصور المختارة صارت في أول الألبوم.");
        router.refresh();
      })
      .catch(() => {
        setGroomPending(false);
        setGroomMsg(fail);
      });
  }, [items, albumId, router]);

  function enqueue(list: FileList | File[] | null, groom = false) {
    const all = Array.from(list ?? []);
    // A folder brings everything in it: keep the photos, say how many other files were left out.
    const files = all.filter((f) => isAlbumFileName(f.name));
    const other = all.length - files.length;
    if (!files.length) return setNote(all.length ? "لا توجد صور مدعومة في ما اخترته." : "اختر صوراً أولاً.");
    if (files.length > ALBUM_MAX_FILES_PER_PICK) return setNote(`الحد ${ALBUM_MAX_FILES_PER_PICK} صورة في كل اختيار. قسّم المجلد إلى أكثر من دفعة.`);
    setNote(other ? `تم تجاهل ${other} ملفاً ليس صورة مدعومة.` : "");
    const keys = queue.add(files);
    if (groom) {
      setGroomMsg("");
      groomKeys.current = [...groomKeys.current, ...keys];
      setFirstCount((c) => c + files.length);
      setGroomPending(true);
    }
    if (inputRef.current) inputRef.current.value = "";
    if (groomRef.current) groomRef.current.value = "";
    if (folderRef.current) folderRef.current.value = "";
    setPicked([]);
  }

  // The album's «نشر الألبوم» waits for the upload (design handoff): tell it whether files are still moving.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent<UploadBusyDetail>(UPLOAD_BUSY_EVENT, { detail: { albumId, busy } }));
  }, [albumId, busy]);
  useEffect(() => () => void window.dispatchEvent(new CustomEvent<UploadBusyDetail>(UPLOAD_BUSY_EVENT, { detail: { albumId, busy: false } })), [albumId]);

  const live = items.filter((i) => i.state !== "canceled" && i.state !== "skipped" && i.size > 0);
  const total = live.reduce((a, i) => a + i.size, 0);
  const sent = live.reduce((a, i) => a + (["processing", "ready"].includes(i.state) ? i.size : i.sent), 0);
  const n = (st: ItemState) => items.filter((i) => i.state === st).length;
  const ready = n("ready");
  const doing = n("uploading") + n("checking") + n("processing");
  const waiting = n("waiting");
  const failed = items.filter((i) => i.state === "failed");
  const counted = items.filter((i) => i.state !== "canceled" && i.state !== "skipped").length;
  const moving = busy || n("processing") > 0;
  const headline = !items.length
    ? ""
    : moving
      ? `جارٍ الرفع: ${ready} من ${counted}`
      : failed.length
        ? `انتهى الرفع مع ${failed.length} صورة فشلت`
        : `اكتمل الرفع: ${ready} صورة جاهزة`;
  const canRetry = (r: UploadItem) => r.state === "failed" && !!(r.file || r.failedAt === "processing");

  // One row per file. The design lists only the failed files; every other file stays under «كل الملفات».
  const row = (r: UploadItem) => (
    <li key={r.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-testid="album-upload-row" data-state={r.state} data-photo-id={r.photoId}>
      <span className="min-w-0 truncate" dir="auto" data-file-name={r.name}>
        {r.name}
        {r.size ? <span className="ms-2 text-[13px] text-adm-muted">{mb(r.size)} MB</span> : null}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {r.state === "uploading" ? <progress max={r.size || 1} value={r.sent} className="h-2 w-28" aria-label={`تقدّم رفع ${r.name}`} /> : null}
        <span className={TONE[r.state] ?? "text-adm-muted"}>
          {LABEL[r.state]}
          {r.state === "uploading" && r.size ? ` ${Math.floor((r.sent / r.size) * 100)}%` : ""}
          {r.message ? ` · ${r.message}` : ""}
        </span>
        {r.warning ? (
          <span className="text-[13px] text-adm-gold-deep" data-testid="album-upload-warning">
            {r.warning}
          </span>
        ) : null}
        {canRetry(r) ? (
          <button type="button" onClick={() => void queue.retry(r.key)} data-testid="album-upload-retry" className="min-h-10 rounded-adm border border-adm-ink/22 bg-white px-3 text-sm font-medium hover:border-adm-ink/40">
            أعد المحاولة
          </button>
        ) : null}
        {["waiting", "checking", "uploading"].includes(r.state) && !r.locked ? (
          <button type="button" onClick={() => queue.cancel(r.key)} data-testid="album-upload-cancel" className="min-h-10 rounded-adm border border-adm-ink/22 bg-white px-3 text-sm hover:border-adm-danger">
            إلغاء
          </button>
        ) : null}
      </span>
    </li>
  );

  return (
    <div className="flex flex-col gap-3.5" data-testid="album-uploader">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          enqueue(e.dataTransfer.files);
        }}
        data-testid="album-dropzone"
        className={`flex flex-col items-center gap-3 rounded-adm-card border-2 border-dashed px-5 py-8 text-center transition-colors ${drag ? "border-adm-gold bg-adm-gold/10" : "border-adm-ink/22 bg-adm-card"}`}
      >
        <p className="text-[17px] font-semibold">اسحب الصور إلى هنا، أو اضغط لاختيارها من الجهاز أو كرت الكاميرا</p>
        {/* Photos first (owner, 2026-12-30/31): choose them with this button, then add the rest normally. */}
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-sm border border-adm-gold bg-adm-gold/10 px-4 text-sm font-semibold text-adm-ink hover:bg-adm-gold/20 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-adm-gold">
          <input
            ref={groomRef}
            type="file"
            multiple
            accept={ALBUM_ACCEPT}
            className="sr-only"
            data-testid="album-upload-groom"
            onChange={(e) => enqueue(e.currentTarget.files, true)}
          />
          اختر الصور التي تريد أن تظهر أولاً
        </label>
        {firstCount ? (
          <p className="text-[13px] text-adm-muted" data-testid="album-first-count">
            صور تظهر أولاً: {firstCount}
          </p>
        ) : null}
        {groomPending ? <p className="text-[13px] text-adm-muted" data-testid="album-groom-pending">الصور المختارة أولاً تُرفع، وبعد ما تجهز بتنحط أول الألبوم.</p> : null}
        {groomMsg ? (
          <p role="status" className="text-sm" data-testid="album-groom-msg">
            {groomMsg}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <FilePicker
            files={picked}
            buttonLabel="إضافة الصور"
            inputProps={{ ref: inputRef, multiple: true, accept: ALBUM_ACCEPT, "data-testid": "album-upload-input", onChange: (e) => setPicked(Array.from(e.currentTarget.files ?? [])) }}
          />
          {/* A whole folder (camera card or the archive drive) starts at once: no second click needed. */}
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-sm border border-adm-gold bg-ivory px-4 text-sm font-medium text-adm-ink hover:bg-adm-gold/15 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-adm-gold">
            <input
              ref={folderRef}
              type="file"
              multiple
              className="sr-only"
              data-testid="album-upload-folder"
              {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
              onChange={(e) => enqueue(e.currentTarget.files)}
            />
            رفع مجلد كامل
          </label>
          <button
            type="button"
            onClick={() => enqueue(inputRef.current?.files ?? null)}
            data-testid="album-upload-start"
            className="inline-flex h-12 items-center rounded-adm bg-adm-gold px-6 font-semibold text-adm-night hover:bg-adm-gold-hover"
          >
            رفع الصور
          </button>
        </div>
        <p className="text-[13px] text-adm-muted">حتى {ALBUM_MAX_FILES_PER_PICK} صورة في المرة. الصور المكرّرة تُتخطّى، وإن انقطع الإنترنت يُستكمل الرفع.</p>
        <p className="text-[13px] text-adm-muted" data-testid="album-upload-limits">
          الصور ({IMAGE_FORMATS}) حتى {fmtMb(ALBUM_IMAGE_MAX_BYTES)} للملف · ملفات RAW ({RAW_FORMATS}) حتى {fmtMb(ALBUM_RAW_MAX_BYTES)} للملف. صور HEIC غير مدعومة حالياً. يُحفظ الأصل كما هو، وتُجهَّز نسخ العرض تلقائياً.
        </p>
      </div>

      {note ? (
        <p role="alert" className="text-sm text-adm-danger-text">
          {note}
        </p>
      ) : null}

      {items.length ? (
        <section className="flex flex-col gap-3 rounded-adm-card border border-adm-ink/10 bg-adm-card p-4" aria-label="تقدّم الرفع" data-testid="album-upload-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div aria-live="polite">
              <p className="text-[17px] font-semibold" data-testid="album-upload-headline">
                {headline}
              </p>
              <p className="text-[13px] text-adm-muted">{moving ? "تُرفع عدة صور معاً." : "الصور الجاهزة ظهرت في الألبوم."}</p>
            </div>
            {busy ? (
              <button type="button" onClick={() => queue.cancelAll()} data-testid="album-upload-cancel-all" className="inline-flex h-10 items-center rounded-adm border border-adm-ink/22 bg-white px-4 font-medium hover:border-adm-danger">
                أوقف الرفع
              </button>
            ) : null}
          </div>
          {total > 0 ? (
            <div data-testid="album-upload-total">
              <progress max={total} value={sent} className="h-2.5 w-full accent-adm-gold" aria-label="التقدّم الإجمالي للرفع" />
              <p className="text-[13px] text-adm-muted">
                {mb(sent)} من {mb(total)} MB
              </p>
            </div>
          ) : null}
          <p role="status" data-testid="album-upload-summary" className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            <span className="text-adm-pub">{ready} جاهزة</span>
            <span>{doing} قيد الرفع والتجهيز</span>
            <span className="text-adm-muted">{waiting} في الانتظار</span>
            {failed.length ? <span className="text-adm-danger-text">{failed.length} فشلت</span> : null}
          </p>
          {failed.length ? (
            <ul role="alert" className="flex flex-col rounded-adm bg-adm-danger-bg text-sm" data-testid="album-upload-failed">
              {failed.map(row)}
            </ul>
          ) : null}
          {busy ? <p className="rounded-adm bg-adm-draft-bg px-3.5 py-2.5 text-sm">أبقِ هذه الصفحة مفتوحة حتى يكتمل الرفع. إن انقطع الإنترنت يُستكمل تلقائياً عند عودته.</p> : null}
          {items.length > failed.length ? (
            <details className="text-sm" data-testid="album-upload-details">
              <summary className="min-h-10 cursor-pointer py-2 font-medium text-adm-gold-deep">كل الملفات ({items.length - failed.length})</summary>
              <ul className="divide-y divide-adm-ink/10 rounded-adm border border-adm-ink/10">{items.filter((i) => i.state !== "failed").slice(0, ROWS_SHOWN).map(row)}</ul>
              {items.length - failed.length > ROWS_SHOWN ? <p className="pt-2 text-[13px] text-adm-muted">تظهر أول {ROWS_SHOWN} ملفاً فقط؛ العدّاد أعلاه يشمل الكل.</p> : null}
            </details>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
