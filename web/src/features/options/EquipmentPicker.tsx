"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { btn, inputCls } from "@/features/admin/ui";
import { addOption } from "./actions";
import { formatEquipment, MAX_QTY, parseEquipment } from "./lists";

/**
 * «المعدات»: one checkbox per list item with a quantity (1–9). The choice is saved as readable text
 * («كاميرا صور ×2، سماعة ×1») in the same equipment_note column. An older free-text note that the picker cannot read
 * is shown as it is and kept unchanged unless the admin changes the selection.
 */
export function EquipmentPicker({ name, items, current, canAdd }: { name: string; items: string[]; current: string | null; canAdd: boolean }) {
  const parsed = useMemo(() => parseEquipment(current), [current]);
  const [labels, setLabels] = useState(() => {
    const extra = (parsed ?? []).map((p) => p.label).filter((l) => !items.includes(l));
    return [...items, ...extra];
  });
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries((parsed ?? []).map((p) => [p.label, p.qty])));
  const [touched, setTouched] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const gid = useId();

  const legacy = parsed === null ? (current ?? "") : "";
  const picks = labels.filter((l) => qty[l]).map((l) => ({ label: l, qty: qty[l] }));
  const out = legacy && !touched ? legacy : (formatEquipment(picks) ?? "");

  function toggle(l: string, on: boolean) {
    setTouched(true);
    setQty((q) => {
      const n = { ...q };
      if (on) n[l] = n[l] || 1;
      else delete n[l];
      return n;
    });
  }
  function save() {
    start(async () => {
      const res = await addOption("equipment", draft);
      if (!res.ok) return setMsg(res.message);
      const l = String(res.data?.label ?? draft.trim());
      setLabels((x) => (x.includes(l) ? x : [...x, l]));
      setTouched(true);
      setQty((q) => ({ ...q, [l]: 1 }));
      setDraft("");
      setAdding(false);
      setMsg(`أُضيف «${l}».`);
    });
  }

  return (
    <fieldset className="flex flex-col gap-2" data-testid="equipment-picker">
      <legend className="mb-1 font-medium">المعدات (داخلية)</legend>
      <input type="hidden" name={name} value={out} />
      {legacy ? (
        <p className="rounded-adm bg-adm-ink/5 p-2 text-[15px]">
          <span className="text-adm-muted">{touched ? "الملاحظة السابقة (ستُستبدل بالاختيار أدناه): " : "الملاحظة الحالية: "}</span>
          {legacy}
        </p>
      ) : null}
      {labels.length === 0 ? <p className="text-[15px] text-adm-muted">لا توجد معدات في القائمة بعد.</p> : null}
      <ul className="flex flex-col gap-1.5">
        {labels.map((l, i) => {
          const on = Boolean(qty[l]);
          const cid = `${gid}-${i}`;
          return (
            <li key={l} className="flex min-h-11 flex-wrap items-center gap-3">
              <label htmlFor={cid} className="flex min-w-0 flex-1 items-center gap-2">
                <input id={cid} type="checkbox" checked={on} onChange={(e) => toggle(l, e.target.checked)} className="size-5" />
                <span>{l}</span>
              </label>
              {on ? (
                <label className="flex items-center gap-1 text-[15px]">
                  <span>العدد</span>
                  <select
                    value={qty[l]}
                    onChange={(e) => {
                      setTouched(true);
                      setQty((q) => ({ ...q, [l]: Number(e.target.value) }));
                    }}
                    className={`${inputCls} !min-h-11 w-20`}
                    aria-label={`عدد ${l}`}
                  >
                    {Array.from({ length: MAX_QTY }, (_, k) => k + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              ) : null}
            </li>
          );
        })}
      </ul>
      {canAdd ? (
        adding ? (
          <div role="group" aria-label="إضافة معدّة" className="flex flex-col gap-2 rounded-adm border border-adm-ink/15 p-3">
            <label className="flex flex-col gap-1 text-[15px]">
              <span>اسم المعدّة الجديدة</span>
              <input
                autoFocus
                value={draft}
                maxLength={120}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (draft.trim()) save();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setAdding(false);
                  }
                }}
                className={inputCls}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={save} disabled={pending || !draft.trim()} className={btn("secondary")}>{pending ? "جارٍ الحفظ…" : "إضافة"}</button>
              <button type="button" onClick={() => setAdding(false)} className={btn("ghost")}>إلغاء</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={btn("ghost", "self-start")}>+ إضافة معدّة…</button>
        )
      ) : null}
      <span role="status" aria-live="polite" className="text-[13px] text-adm-muted">{msg}</span>
    </fieldset>
  );
}
