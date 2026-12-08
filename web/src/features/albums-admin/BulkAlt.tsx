"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { inputCls } from "@/features/admin/ui";
import { bidiDir } from "@/lib/bidi";
import { setPhotoAlts } from "./actions";

/**
 * Bulk alt-text editing for one album: every photo's «وصف الصورة» field registers here; one bar shows how many are
 * changed and saves them together («حفظ الأوصاف»). A partial failure marks only the failed fields (aria-invalid +
 * message linked with aria-describedby) and keeps what the admin typed; saved fields get the new value as baseline.
 * Leaving the page with unsaved descriptions asks first. Nothing is generated: the texts are exactly what was typed.
 */
type Ctx = {
  setValue: (id: string, value: string, baseline: string) => void;
  error: (id: string) => string | undefined;
  /** The text stored by someone else, when saving this field hit a conflict. */
  conflict: (id: string) => string | undefined;
  baseline: (id: string, initial: string) => string;
};
const BulkAltCtx = createContext<Ctx | null>(null);

export function BulkAltProvider({ albumId, children }: { albumId: string; children: ReactNode }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [baselines, setBaselines] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [initials, setInitials] = useState<Record<string, string>>({});

  const dirtyIds = useMemo(
    () => Object.keys(values).filter((id) => values[id] !== (baselines[id] ?? initials[id] ?? "")),
    [values, baselines, initials],
  );

  const setValue = useCallback((id: string, value: string, base: string) => {
    setInitials((i) => (id in i ? i : { ...i, [id]: base }));
    setValues((v) => ({ ...v, [id]: value }));
    setMsg(null);
  }, []);

  useEffect(() => {
    if (!dirtyIds.length) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyIds.length]);

  async function save() {
    if (!dirtyIds.length || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      // `expected` = the text this editor last loaded or saved: the server refuses to overwrite a newer edit.
      const res = await setPhotoAlts(albumId, dirtyIds.map((id) => ({ id, alt: values[id], expected: baselines[id] ?? initials[id] ?? "" })));
      const nextErrors: Record<string, string> = {};
      const nextConflicts: Record<string, string> = {};
      const saved: Record<string, string> = {};
      for (const r of res.results) {
        if (r.ok) saved[r.id] = values[r.id];
        else {
          nextErrors[r.id] = r.message ?? "تعذّر الحفظ.";
          // Conflict: the newer stored text becomes the baseline, so saving again is a deliberate overwrite.
          if (r.conflict) {
            nextConflicts[r.id] = r.current ?? "";
            saved[r.id] = r.current ?? "";
          }
        }
      }
      setBaselines((b) => ({ ...b, ...saved }));
      setErrors(nextErrors);
      setConflicts(nextConflicts);
      setMsg({ ok: res.ok, text: res.message });
    } catch {
      setMsg({ ok: false, text: "تعذّر الاتصال بالخادم — لم يُحفظ شيء، والنصوص ما زالت في الحقول." });
    } finally {
      setBusy(false);
    }
  }

  const ctx = useMemo<Ctx>(
    () => ({
      setValue,
      error: (id) => errors[id],
      conflict: (id) => conflicts[id],
      baseline: (id, init) => baselines[id] ?? init,
    }),
    [setValue, errors, conflicts, baselines],
  );

  return (
    <BulkAltCtx.Provider value={ctx}>
      {children}
      <div
        data-testid="bulk-alt-bar"
        data-dirty={dirtyIds.length}
        className={`sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mt-4 flex flex-wrap items-center gap-3 rounded-md border bg-ivory p-3 shadow-lg ${
          dirtyIds.length ? "border-adm-gold" : "border-adm-ink/10"
        }`}
      >
        <p className="text-sm" aria-live="polite">
          {dirtyIds.length ? `تغييرات غير محفوظة في ${dirtyIds.length} ${dirtyIds.length === 1 ? "وصف" : "أوصاف"}` : "لا توجد تغييرات غير محفوظة في الأوصاف."}
        </p>
        <button
          type="button"
          onClick={save}
          disabled={!dirtyIds.length || busy}
          data-testid="bulk-alt-save"
          className="inline-flex min-h-11 items-center rounded-sm bg-adm-gold px-4 text-sm font-medium text-ink hover:bg-adm-gold-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "جارٍ الحفظ…" : "حفظ الأوصاف"}
        </button>
        {msg ? (
          <p role={msg.ok ? "status" : "alert"} data-testid="bulk-alt-msg" data-ok={msg.ok ? "1" : "0"} className={`text-sm ${msg.ok ? "text-adm-pub" : "text-adm-danger-text"}`}>
            {msg.text}
          </p>
        ) : null}
      </div>
    </BulkAltCtx.Provider>
  );
}

/** One photo's alt field (visible label, error linked to the input). */
export function AltField({ photoId, initial, index }: { photoId: string; initial: string; index: number }) {
  const ctx = useContext(BulkAltCtx);
  const id = useId();
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const register = ctx?.setValue;
  // The field is in the server HTML, so the admin can type in it before the page's script has started (slow phone,
  // slow connection). That text stays in the field but never reached onChange: without this it is not counted as a
  // change and «حفظ الأوصاف» would leave it out. Once, when the field becomes interactive, take what is in it.
  useEffect(() => {
    const typed = input.current?.value;
    if (typed === undefined || typed === initial) return;
    setValue(typed);
    register?.(photoId, typed, initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on mount: later edits go through onChange
  }, []);
  const error = ctx?.error(photoId);
  const conflict = ctx?.conflict(photoId);
  const dirty = value !== (ctx?.baseline(photoId, initial) ?? initial);
  return (
    <div className="mt-2 text-sm">
      <label htmlFor={id} className="mb-1 block font-medium">
        وصف الصورة {index} (نص بديل){dirty ? <span className="ms-2 text-[13px] text-adm-gold-deep">· غير محفوظ</span> : null}
      </label>
      <input
        ref={input}
        id={id}
        value={value}
        maxLength={300}
        data-testid="photo-alt"
        data-photo-id={photoId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : `${id}-help`}
        onChange={(e) => {
          setValue(e.target.value);
          ctx?.setValue(photoId, e.target.value, initial);
        }}
        className={`${inputCls} w-full ${error ? "!border-adm-danger" : ""}`}
      />
      {error ? (
        <div id={`${id}-err`} role="alert" data-testid="photo-alt-error" className="mt-1 text-[13px] text-adm-danger-text">
          <p>{error}</p>
          {conflict !== undefined ? (
            <p data-testid="photo-alt-conflict" className="mt-1 rounded-sm bg-adm-ground p-2 text-adm-ink">
              النص المحفوظ حالياً: <bdi dir={bidiDir(conflict)}>{conflict || "(فارغ)"}</bdi>
            </p>
          ) : null}
        </div>
      ) : (
        <p id={`${id}-help`} className="mt-1 text-[13px] text-adm-muted">
          وصف قصير لما في الصورة لمن لا يراها. يُحفظ مع «حفظ الأوصاف».
        </p>
      )}
    </div>
  );
}
