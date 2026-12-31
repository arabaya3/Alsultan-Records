"use client";

import { useId, useRef, useState, useTransition } from "react";
import { inputCls, btn } from "@/features/admin/ui";
import { addOption } from "./actions";
import { BASE_STATUSES, LIST_META, type ListKey, type SelectOption } from "./lists";
import { EVENT_STATUS } from "@/features/admin/labels";

const ADD = "__add__";

/**
 * A select fed by an editable list. For admins the last option «+ إضافة …» opens a small input under the select;
 * saving adds the row (server action, admin only) and selects it. Staff get the plain select.
 * Nested <form> is not allowed inside the event form, so the add is a button + a direct server-action call.
 */
export function OptionSelect({
  name,
  label,
  listKey,
  options: initial,
  defaultValue,
  canAdd,
  allowEmpty = false,
  testId,
}: {
  name: string;
  label: string;
  listKey: ListKey;
  options: SelectOption[];
  defaultValue?: string;
  canAdd: boolean;
  /** A first empty option («—»), e.g. a city that is not known yet. */
  allowEmpty?: boolean;
  testId?: string;
}) {
  const id = useId();
  const [options, setOptions] = useState(initial);
  const [value, setValue] = useState(defaultValue ?? (allowEmpty ? "" : (initial[0]?.value ?? "")));
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [base, setBase] = useState<string>("planned");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const selectRef = useRef<HTMLSelectElement>(null);
  const meta = LIST_META[listKey];

  const groups: { grp: string | null; items: SelectOption[] }[] = [];
  for (const o of options) {
    const g = o.grp ?? null;
    const last = groups[groups.length - 1];
    if (last && last.grp === g) last.items.push(o);
    else groups.push({ grp: g, items: [o] });
  }

  function cancel() {
    setAdding(false);
    setDraft("");
    setMsg("");
    selectRef.current?.focus();
  }
  function save() {
    start(async () => {
      const res = await addOption(listKey, draft, base);
      if (!res.ok) {
        setMsg(res.message);
        return;
      }
      const v = String(res.data?.value ?? draft);
      const l = String(res.data?.label ?? draft);
      setOptions((o) => [...o, { value: v, label: l, grp: null }]);
      setValue(v);
      setAdding(false);
      setDraft("");
      setMsg(`أُضيف «${l}».`);
      selectRef.current?.focus();
    });
  }

  return (
    <div className="flex flex-col gap-[5px]" data-testid={testId}>
      <label htmlFor={id} className="font-medium">{label}</label>
      <select
        id={id}
        ref={selectRef}
        name={adding ? undefined : name}
        value={adding ? ADD : value}
        onChange={(e) => {
          if (e.target.value === ADD) {
            setAdding(true);
            setMsg("");
          } else {
            setValue(e.target.value);
            setAdding(false);
          }
        }}
        className={inputCls}
      >
        {allowEmpty ? <option value="">—</option> : null}
        {groups.map((g, i) =>
          g.grp ? (
            <optgroup key={`${g.grp}-${i}`} label={g.grp}>
              {g.items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          ) : (
            g.items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
          ),
        )}
        {canAdd ? <option value={ADD}>{meta.add}</option> : null}
      </select>
      {/* While adding, the select shows «+ إضافة …»; the real value is still sent. */}
      {adding ? <input type="hidden" name={name} value={value} /> : null}
      {adding ? (
        <div role="group" aria-label={meta.add.replace(/^\+\s*/, "").replace("…", "")} className="mt-1 flex flex-col gap-2 rounded-adm border border-adm-ink/15 p-3">
          <label className="flex flex-col gap-1 text-[15px]">
            <span>{`اسم ${meta.noun} الجديد`}</span>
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
                  cancel();
                }
              }}
              className={inputCls}
            />
          </label>
          {listKey === "event_status" ? (
            <label className="flex flex-col gap-1 text-[15px]">
              <span>تُحسب كمرحلة</span>
              <select value={base} onChange={(e) => setBase(e.target.value)} className={inputCls}>
                {BASE_STATUSES.map((s) => <option key={s} value={s}>{EVENT_STATUS[s]}</option>)}
              </select>
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} disabled={pending || !draft.trim()} className={btn("secondary")}>
              {pending ? "جارٍ الحفظ…" : "إضافة"}
            </button>
            <button type="button" onClick={cancel} className={btn("ghost")}>إلغاء</button>
          </div>
        </div>
      ) : null}
      <span role="status" aria-live="polite" className="text-[13px] text-adm-muted">{msg}</span>
    </div>
  );
}
