"use client";

import { startTransition, useActionState, useId, useRef, type FormEvent, type ReactNode } from "react";
import type { ActionResult } from "./result";
import { ModalCancel } from "./Modal";

type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

const btnBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-adm px-4 transition-[background,transform] duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50";
const KIND = {
  primary: "min-h-12 bg-adm-gold px-6 font-semibold text-adm-night hover:bg-adm-gold-hover",
  secondary: "min-h-12 border border-adm-ink bg-transparent px-[18px] font-medium text-adm-ink hover:bg-adm-ink/5",
  ghost: "border border-adm-ink/20 bg-transparent text-adm-ink hover:border-adm-ink/40",
  danger: "bg-transparent text-adm-danger-text hover:bg-adm-danger-bg",
} as const;

export type Confirm = { title: string; body?: string; confirmLabel?: string };

/**
 * Server-action form with inline result message and optional custom
 * confirmation dialog (never window.confirm).
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  kind = "secondary",
  confirm,
  className = "",
  resetOnSuccess = false,
  disabled = false,
  testId,
  inline = false,
  id,
  variant = "button",
  icon,
  submitName,
  submitValue,
  secondary,
  foot,
}: {
  action: Action;
  children?: ReactNode;
  submitLabel: string;
  kind?: keyof typeof KIND;
  confirm?: Confirm;
  className?: string;
  resetOnSuccess?: boolean;
  disabled?: boolean;
  testId?: string;
  inline?: boolean;
  id?: string;
  /** "menu": a full-width row inside a RowMenu (icon + label), its result message under it. */
  variant?: "button" | "menu";
  icon?: ReactNode;
  /** Sent with the main submit button (e.g. intent=publish). */
  submitName?: string;
  submitValue?: string;
  /** A second submit button sending the same `submitName` with its own value (e.g. «حفظ كمسودة», intent=draft). */
  secondary?: { label: string; value: string };
  /** One line after the buttons (e.g. what «نشر» and «حفظ كمسودة» do). */
  foot?: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(async (prev, fd) => {
    const r = await action(prev, fd);
    if (r.ok && resetOnSuccess) formRef.current?.reset();
    // A dialog around this form clears its «unsaved» flag (Modal).
    if (r.ok) formRef.current?.dispatchEvent(new CustomEvent("admin-saved", { bubbles: true }));
    return r;
  }, { ok: true, message: "" });

  // Submit through onSubmit (not <form action>) so React does not auto-reset the
  // form: on an error the user keeps what they typed.
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Keep which submit button was pressed (intent=publish | draft).
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(e.currentTarget, submitter?.form === e.currentTarget ? submitter : null);
    startTransition(() => formAction(fd));
  }

  const menu = variant === "menu";
  const btnCls = menu
    ? `flex min-h-11 w-full items-center gap-3 rounded-adm px-3 text-start disabled:opacity-50 ${kind === "danger" ? "text-adm-danger-text hover:bg-adm-danger-bg" : "hover:bg-adm-ground focus-visible:bg-adm-ground"}`
    : `${btnBase} ${KIND[kind]}`;
  const label = (
    <>
      {menu && icon ? <span aria-hidden="true" className={kind === "danger" ? "" : "text-adm-muted"}>{icon}</span> : null}
      <span className={menu ? "flex-1" : undefined}>{pending ? "جارٍ التنفيذ…" : submitLabel}</span>
    </>
  );
  return (
    <form
      ref={formRef}
      id={id}
      onSubmit={onSubmit}
      data-testid={testId}
      className={menu ? `block ${className}` : inline ? `inline-flex flex-wrap items-center gap-2 ${className}` : `space-y-3 ${className}`}
    >
      {children}
      <div className={menu ? "block" : "flex flex-wrap items-center gap-3"}>
        {confirm ? (
          <button
            type="button"
            disabled={pending || disabled}
            className={btnCls}
            onClick={() => {
              if (formRef.current?.reportValidity()) dialogRef.current?.showModal();
            }}
          >
            {label}
          </button>
        ) : (
          <button type="submit" name={submitName} value={submitValue} disabled={pending || disabled} className={btnCls}>
            {label}
          </button>
        )}
        {secondary && !menu ? (
          <button type="submit" name={submitName} value={secondary.value} disabled={pending || disabled} className={`${btnBase} ${KIND.secondary}`}>
            {secondary.label}
          </button>
        ) : null}
        {menu ? null : <ModalCancel />}
        {foot && !menu ? <span className="flex-[1_1_160px] text-[13px] text-adm-muted">{foot}</span> : null}
        {state.message ? (
          <p
            role={state.ok ? "status" : "alert"}
            data-testid="action-msg"
            data-ok={state.ok ? "1" : "0"}
            className={`${menu ? "px-3 pb-1 text-[13px]" : "text-sm"} ${state.ok ? "text-adm-pub" : "text-adm-danger-text"}`}
          >
            {state.message}
          </p>
        ) : null}
      </div>
      {confirm ? (
        <dialog
          ref={dialogRef}
          aria-labelledby={titleId}
          aria-describedby={confirm.body ? bodyId : undefined}
          className="m-auto w-[440px] max-w-[calc(100%-40px)] rounded-adm-card border-0 bg-adm-card p-0 text-adm-ink backdrop:bg-adm-night/55"
        >
          <div className="flex flex-col gap-3 p-[22px]">
            <h2 id={titleId} className="text-xl font-semibold">
              {confirm.title}
            </h2>
            {confirm.body ? <p id={bodyId} className="text-adm-muted">{confirm.body}</p> : null}
            {/* Red only for delete / discard; gold for approvals, publish and overrides (design handoff). */}
            <div className="flex flex-row-reverse flex-wrap justify-end gap-2">
              <button type="button" className={`${btnBase} min-h-12 border border-adm-ink px-5 font-medium`} onClick={() => dialogRef.current?.close()}>
                لا، ارجع
              </button>
              <button
                type="button"
                data-testid="confirm-yes"
                className={`${btnBase} min-h-12 px-5 font-semibold ${kind === "danger" ? "bg-adm-danger text-white hover:opacity-90" : "bg-adm-gold text-adm-night hover:bg-adm-gold-hover"}`}
                onClick={() => {
                  dialogRef.current?.close();
                  formRef.current?.requestSubmit();
                }}
              >
                {confirm.confirmLabel ?? "تأكيد"}
              </button>
            </div>
          </div>
        </dialog>
      ) : null}
    </form>
  );
}
