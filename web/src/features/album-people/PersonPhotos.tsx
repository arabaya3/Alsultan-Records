"use client";

/* eslint-disable @next/next/no-img-element -- short-lived signed URLs (admin previews) */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaceAvatar, type FaceBox } from "@/components/media/gallery/FaceAvatar";
import { btn, inputCls } from "@/features/admin/ui";
import type { ActionResult } from "@/features/admin/result";
import { movePersonPhotos, setPersonCover } from "./actions";

type Item = { id: string; thumb: string | null; label: string; width: number | null; height: number | null; box: FaceBox | null };

/**
 * The photos of one group, for review: tick the photos that do not belong, then move them to another person, to a
 * new person (separating two people who were mixed) or out of the group. Each tile shows the matched face next to
 * the whole photo, and «غلاف» picks the representative picture.
 */
export function PersonPhotos({ personId, coverPhotoId, photos, targets }: { personId: string; coverPhotoId: string | null; photos: Item[]; targets: { id: string; label: string }[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [to, setTo] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const all = photos.length > 0 && picked.size === photos.length;

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = (action: (p: ActionResult, fd: FormData) => Promise<ActionResult>, fd: FormData, after?: (r: ActionResult) => void) =>
    start(async () => {
      const r = await action({ ok: true, message: "" }, fd);
      setResult(r);
      if (r.ok) after?.(r);
    });

  const move = () => {
    if (!to || !picked.size) return;
    const fd = new FormData();
    fd.set("person", personId);
    fd.set("to", to);
    for (const id of picked) fd.append("photo", id);
    run(movePersonPhotos, fd, () => {
      setPicked(new Set());
      setTo("");
      router.refresh();
    });
  };
  const cover = (photoId: string) => {
    const fd = new FormData();
    fd.set("person", personId);
    fd.set("photo", photoId);
    run(setPersonCover, fd, () => router.refresh());
  };

  return (
    <div data-testid="person-photos">
      <div className="sticky top-0 z-10 -mx-1 mb-3 flex flex-wrap items-center gap-3 rounded-adm bg-adm-card/95 px-1 py-2 backdrop-blur">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
          <input type="checkbox" className="size-5" checked={all} onChange={() => setPicked(all ? new Set() : new Set(photos.map((p) => p.id)))} data-testid="person-select-all" />
          تحديد الكل
        </label>
        <span className="text-adm-muted tabular-nums" role="status" data-testid="person-picked">
          {picked.size ? `${picked.size} محددة` : "حدّد الصور التي لا تخص هذا الشخص"}
        </span>
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="انقل الصور المحددة إلى" className={`${inputCls} min-w-0 flex-[1_1_220px]`} data-testid="person-move-target">
          <option value="" disabled>
            انقل المحدد إلى…
          </option>
          <option value="new">شخص جديد (فصل المجموعة)</option>
          <option value="none">لا أحد (إزالة من المجموعة)</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <button type="button" className={btn("secondary")} disabled={!to || !picked.size || pending} onClick={move} data-testid="person-move">
          {pending ? "جارٍ التنفيذ…" : "انقل"}
        </button>
      </div>
      <p role="status" data-testid="person-photos-msg" data-ok={result ? String(result.ok) : undefined} className={`m-0 mb-3 min-h-6 text-sm ${result && !result.ok ? "text-adm-danger-text" : "text-adm-pub"}`}>
        {result?.message}
      </p>
      <ol className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4" aria-label="صور المجموعة">
        {photos.map((p) => {
          const on = picked.has(p.id);
          const isCover = p.id === coverPhotoId;
          return (
            <li key={p.id} className={`rounded-adm border p-2 ${on ? "border-adm-gold bg-adm-draft-bg/50" : "border-adm-ink/10"}`} data-testid="person-photo" data-photo-id={p.id} data-picked={on ? "1" : "0"}>
              <label className="relative block cursor-pointer">
                {p.thumb ? (
                  <img src={p.thumb} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-sm bg-adm-ground object-contain" />
                ) : (
                  <span className="flex aspect-[4/3] w-full items-center justify-center rounded-sm bg-adm-ground text-sm text-adm-muted">لا معاينة</span>
                )}
                {p.thumb && p.box ? (
                  <span className="absolute end-1.5 bottom-1.5 rounded-full ring-2 ring-white">
                    <FaceAvatar src={p.thumb} box={p.box} width={p.width} height={p.height} size="2.75rem" />
                  </span>
                ) : null}
                <span className="mt-2 flex min-h-11 items-center gap-2">
                  <input type="checkbox" className="size-5" checked={on} onChange={() => toggle(p.id)} aria-label={`تحديد ${p.label}`} />
                  <span className="text-[13px] text-adm-muted">{p.label}</span>
                </span>
              </label>
              {isCover ? (
                <span className="inline-flex min-h-11 items-center text-[13px] font-medium text-adm-gold-deep" data-testid="person-cover-current">
                  صورة الغلاف
                </span>
              ) : (
                <button type="button" className="inline-flex min-h-11 items-center border-0 bg-transparent p-0 text-[13px] text-adm-gold-deep underline underline-offset-4 disabled:opacity-50" disabled={pending} onClick={() => cover(p.id)} data-testid="person-set-cover">
                  اجعلها الغلاف
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
