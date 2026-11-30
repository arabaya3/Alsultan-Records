"use client";

import { useRef, useState, type ReactNode } from "react";
import { ActionForm, type Confirm } from "@/features/admin/ActionForm";
import type { ActionResult } from "@/features/admin/result";

type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

/** Runs in a row at most: a run that keeps failing to move forward stops instead of looping. */
const MAX_RUNS = 200;

/**
 * «نشر على فيسبوك» with automatic continuation: one press (and one confirmation) runs the server action again and
 * again, each run within the platform time limit, until every chosen photo is up and the single post is made. Each run
 * saves its progress on the server, so «إيقاف» or closing the page loses nothing: «متابعة النشر» picks up from the
 * last saved photo, and no photo is sent twice (album-core.ts).
 */
export function FbAutoPublish({
  action,
  submitLabel,
  confirm,
  disabled,
  children,
}: {
  action: Action;
  submitLabel: string;
  confirm: Confirm;
  disabled: boolean;
  children: ReactNode;
}) {
  const stop = useRef(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [running, setRunning] = useState(false);

  async function loop(prev: ActionResult, fd: FormData): Promise<ActionResult> {
    stop.current = false;
    setRunning(true);
    try {
      let r = await action(prev, fd);
      for (let i = 1; i < MAX_RUNS; i++) {
        const remaining = Number(r.data?.remaining ?? 0);
        const total = Number(r.data?.total ?? 0);
        if (total) setProgress({ done: total - remaining, total });
        if (!r.ok || remaining <= 0) return r;
        if (stop.current) return { ok: true, message: `توقف النشر عند ${total - remaining} من ${total} صورة. اضغط «متابعة النشر» للإكمال.` };
        r = await action(r, fd);
      }
      return r;
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-3">
      {progress ? (
        <div data-testid="fb-album-progress" className="text-sm">
          <progress value={progress.done} max={progress.total} className="h-2 w-full accent-gold" aria-label="تقدّم رفع الصور" />
          <p role="status" className="mt-1">
            رُفعت {progress.done} من {progress.total} صورة{progress.done < progress.total ? "… اترك الصفحة مفتوحة." : "."}
          </p>
        </div>
      ) : null}
      <ActionForm action={loop} submitLabel={submitLabel} kind="primary" testId="fb-album-submit" disabled={disabled} confirm={confirm}>
        {children}
      </ActionForm>
      {running ? (
        <button
          type="button"
          data-testid="fb-album-stop"
          onClick={() => (stop.current = true)}
          className="inline-flex min-h-11 items-center rounded-sm border border-cream-line px-4 text-sm"
        >
          إيقاف بعد الدفعة الحالية
        </button>
      ) : null}
    </div>
  );
}
