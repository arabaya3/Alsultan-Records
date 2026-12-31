"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { createAlbumDraft } from "./actions";
import { ALBUM_ACCEPT, ALBUM_IMAGE_MAX_BYTES, ALBUM_RAW_MAX_BYTES, fmtMb } from "./rules";
import { putHandoff } from "./upload-handoff";
import { FilePicker } from "./FilePicker";

/**
 * «ألبوم جديد»: details + photos on one form → «إنشاء ورفع». The album is created as a DRAFT (never published
 * automatically), then the editor opens and the chosen photos start uploading there right away — no second
 * picking, no other list. If creating fails, every field and the chosen photos stay as they were.
 */
export function NewAlbumForm({ children }: { children: ReactNode }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  // «اختر الصور التي تريد أن تظهر أولاً» (owner 2026-12-31): upload first and lead the album; «إضافة الصور» follow.
  const [first, setFirst] = useState<File[]>([]);
  const total = files.length + first.length;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [drag, setDrag] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const fd = new FormData(e.currentTarget);
      fd.delete("photos"); // files go straight to storage from the editor, never through this request
      fd.delete("photos_first");
      const r = await createAlbumDraft(fd);
      if (!r.ok || !r.id) {
        setMsg({ ok: false, text: r.message ?? "تعذّر إنشاء الألبوم." });
        return;
      }
      if (total) putHandoff(r.id, files, first);
      setMsg({ ok: true, text: total ? "انعمل الألبوم — بلّش رفع الصور…" : "انعمل الألبوم." });
      router.push(`/admin/albums/${r.id}`);
    } catch {
      setMsg({ ok: false, text: "تعذّر الاتصال بالخادم — بياناتك والصور المختارة ما زالت هنا." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} data-testid="album-create" className="space-y-4">
      {children}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          setFiles((f) => [...f, ...Array.from(e.dataTransfer.files)]);
        }}
        className={`rounded-md border-2 border-dashed p-3 ${drag ? "border-adm-gold bg-adm-gold/10" : "border-adm-ink/10"}`}
      >
        <div className="block text-sm">
          <span className="mb-1 block font-medium">صور الألبوم (اختياري — بتقدر تضيف لاحقاً)</span>
          <div className="mb-3">
            <FilePicker
              files={first}
              buttonLabel="اختر الصور التي تريد أن تظهر أولاً"
              hint="تُرفع أولاً وتظهر في أول الألبوم."
              inputProps={{ name: "photos_first", multiple: true, accept: ALBUM_ACCEPT, "data-testid": "album-create-first", onChange: (e) => setFirst(Array.from(e.currentTarget.files ?? [])) }}
            />
          </div>
          <FilePicker
            buttonLabel="إضافة الصور"
            files={files}
            hint={`اختر أو اسحب الصور هنا · الصور حتى ${fmtMb(ALBUM_IMAGE_MAX_BYTES)} وملفات RAW حتى ${fmtMb(ALBUM_RAW_MAX_BYTES)} للملف.`}
            inputProps={{ name: "photos", multiple: true, accept: ALBUM_ACCEPT, "data-testid": "album-create-photos", onChange: (e) => setFiles(Array.from(e.currentTarget.files ?? [])) }}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center rounded-sm bg-adm-gold px-5 text-sm font-medium text-ink hover:bg-adm-gold-hover disabled:opacity-50">
          {busy ? "جارٍ الإنشاء…" : total ? `إنشاء ورفع (${total})` : "إنشاء الألبوم"}
        </button>
        {msg ? (
          <p role={msg.ok ? "status" : "alert"} data-testid="action-msg" data-ok={msg.ok ? "1" : "0"} className={`text-sm ${msg.ok ? "text-adm-pub" : "text-adm-danger-text"}`}>
            {msg.text}
          </p>
        ) : null}
      </div>
    </form>
  );
}
