"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const noop = () => () => {};

/**
 * Centred dialog for add / edit forms (native <dialog>: top layer, Esc, focus kept inside, focus returns to the
 * opener). The form inside keeps its own submit button; the dialog adds the close «×» and a «إلغاء» (ModalCancel).
 *
 * Unsaved changes: any typing inside marks the dialog dirty; closing it then asks first («إغلاق دون حفظ؟») and, if
 * confirmed, resets the forms to what was loaded. A successful save (the admin forms dispatch `admin-saved`) clears
 * the flag; `closeOnSave` also closes the dialog.
 */
type Ctx = { close: () => void };
const ModalCtx = createContext<Ctx | null>(null);

export function useModal() {
  return useContext(ModalCtx);
}

export function Modal({
  title,
  trigger,
  triggerClassName,
  children,
  size = "md",
  testId,
  closeOnSave = false,
  defaultOpen = false,
}: {
  title: string;
  /** The opener's content (text, icon…); rendered inside a <button>. */
  trigger: ReactNode;
  triggerClassName?: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  testId?: string;
  closeOnSave?: boolean;
  defaultOpen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  // The dialog is rendered at the end of <body>: a Modal may sit inside another form (e.g. the logo dialog next to the
  // identity form) without nesting forms. Its React events stop at the dialog so they never reach that outer form.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

  const open = useCallback(() => {
    setAsking(false);
    ref.current?.showModal();
  }, []);
  const shut = useCallback(() => {
    setAsking(false);
    setDirty(false);
    ref.current?.close();
  }, []);
  const discard = useCallback(() => {
    ref.current?.querySelectorAll("form").forEach((f) => f.reset());
    shut();
  }, [shut]);
  const close = useCallback(() => {
    if (dirty) setAsking(true);
    else shut();
  }, [dirty, shut]);

  useEffect(() => {
    if (defaultOpen && mounted) ref.current?.showModal();
  }, [defaultOpen, mounted]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      // Esc: same rule as the close button.
      e.preventDefault();
      close();
    };
    const onSaved = () => {
      setDirty(false);
      setAsking(false);
      if (closeOnSave) d.close();
    };
    d.addEventListener("cancel", onCancel);
    d.addEventListener("admin-saved", onSaved);
    return () => {
      d.removeEventListener("cancel", onCancel);
      d.removeEventListener("admin-saved", onSaved);
    };
  }, [close, closeOnSave]);

  // Form drawer (design handoff): 560px on the left edge, full width on phones; «lg» keeps a wider panel for the
  // few editors that need it (e.g. the album photo picker).
  const width = size === "lg" ? "w-[min(100vw,60rem)]" : "w-[min(100vw,560px)]";

  return (
    <ModalCtx.Provider value={{ close }}>
      <button
        type="button"
        onClick={open}
        className={triggerClassName}
        aria-haspopup="dialog"
        data-testid={testId ? `${testId}-open` : undefined}
      >
        {trigger}
      </button>
      {mounted
        ? createPortal(
            <dialog
              ref={ref}
              aria-labelledby={titleId}
              data-testid={testId}
              onInput={(e) => {
                e.stopPropagation();
                setDirty(true);
              }}
              onChange={(e) => {
                e.stopPropagation();
                setDirty(true);
              }}
              onSubmit={(e) => e.stopPropagation()}
              className={`fixed inset-y-0 end-0 start-auto m-0 h-dvh max-h-dvh ${width} max-w-full overflow-hidden border-0 bg-adm-card p-0 text-adm-ink shadow-[0_0_0_1px_rgb(22_27_41/0.12)] backdrop:bg-adm-night/50`}
            >
              <div className="flex h-dvh flex-col">
                <div className="flex items-center justify-between gap-3 border-b border-adm-ink/10 px-[22px] py-4">
                  <div className="flex-1">
                    <h2 id={titleId} className="text-[21px] font-semibold">
                      {title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="إغلاق"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-adm border border-adm-ink/20 bg-transparent text-adm-ink hover:border-adm-ink/40"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      width="22"
                      height="22"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>
                {asking ? (
                  <div
                    role="alertdialog"
                    aria-live="assertive"
                    className="mx-[22px] mt-3 flex flex-wrap items-center gap-3 rounded-adm bg-adm-draft-bg px-3.5 py-3 text-adm-draft"
                  >
                    <span className="flex-1 font-medium">
                      لديك تغييرات غير محفوظة. إغلاق دون حفظ؟
                    </span>
                    <button
                      type="button"
                      onClick={discard}
                      className="min-h-11 rounded-adm bg-adm-danger px-3.5 text-white"
                      data-testid="modal-discard"
                    >
                      إغلاق دون حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => setAsking(false)}
                      className="min-h-11 rounded-adm border border-adm-ink px-3.5 text-adm-ink"
                    >
                      متابعة التعديل
                    </button>
                  </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-y-auto px-[22px] py-[18px]">
                  {children}
                </div>
              </div>
            </dialog>,
            document.body,
          )
        : null}
    </ModalCtx.Provider>
  );
}

/** «إلغاء» next to a form's submit button inside a Modal (same rule as «×»). Renders nothing outside a Modal. */
export function ModalCancel({ label = "إلغاء" }: { label?: string }) {
  const m = useModal();
  if (!m) return null;
  return (
    <button
      type="button"
      onClick={m.close}
      className="inline-flex min-h-12 items-center justify-center rounded-adm bg-transparent px-3.5 text-adm-ink hover:bg-adm-ink/5"
    >
      {label}
    </button>
  );
}
