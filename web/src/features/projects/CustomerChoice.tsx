"use client";

import { useState } from "react";

const inputCls = "h-12 w-full rounded-adm border border-adm-ink/22 bg-white px-3 text-start";

/**
 * «العميل» in the new-event form (design handoff): choose an existing customer, or «+ عميل جديد» to type the new
 * customer's name and phone here; both are then saved together with the event (one transaction on the server).
 */
export function CustomerChoice({ customers, preset }: { customers: { id: string; full_name: string; phone: string | null }[]; preset: string }) {
  const [mode, setMode] = useState<"existing" | "new">(customers.length ? "existing" : "new");
  return (
    <fieldset className="flex flex-col gap-2.5" data-testid="customer-choice">
      <legend className="mb-1 font-medium">العميل</legend>
      <input type="hidden" name="customer_mode" value={mode} />
      {mode === "existing" ? (
        <>
          <select name="customer_id" required defaultValue={preset} aria-label="العميل" className={inputCls}>
            <option value="" disabled>
              اختر العميل
            </option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
                {c.phone ? ` · ${c.phone}` : ""}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setMode("new")} className="w-fit min-h-10 font-semibold text-adm-gold-deep" data-testid="customer-new">
            + عميل جديد
          </button>
        </>
      ) : (
        <div className="grid gap-3 rounded-adm border border-adm-ink/10 bg-adm-ground p-3.5 sm:grid-cols-2">
          <label className="flex flex-col gap-[5px]">
            <span className="font-medium">اسم العميل</span>
            <input name="new_full_name" required maxLength={200} autoComplete="off" className={inputCls} />
          </label>
          <label className="flex flex-col gap-[5px]">
            <span className="font-medium">رقم الجوال</span>
            <input name="new_phone" type="tel" dir="ltr" maxLength={32} className={inputCls} />
          </label>
          <label className="flex flex-col gap-[5px] sm:col-span-2">
            <span className="font-medium">
              البريد الإلكتروني <span className="font-normal text-adm-muted">(اختياري)</span>
            </span>
            <input name="new_email" type="email" dir="ltr" maxLength={320} className={inputCls} />
          </label>
          <p className="text-[13px] text-adm-muted sm:col-span-2">يُحفظ العميل مع المناسبة معاً. إن لم تُحفظ المناسبة لا يُضاف العميل.</p>
          {customers.length ? (
            <button type="button" onClick={() => setMode("existing")} className="w-fit min-h-10 font-semibold text-adm-gold-deep sm:col-span-2">
              اختر عميلاً موجوداً بدلاً من ذلك
            </button>
          ) : null}
        </div>
      )}
    </fieldset>
  );
}
