"use client";

import { useId, useState } from "react";
import { whatsappHref } from "@/lib/whatsapp";
import { bookingMessage, FULL_PACKAGE, FULL_PACKAGE_INCLUDES, OCCASIONS, OTHER_OCCASION, SERVICES } from "./booking-message";

/**
 * «احجز مناسبتك»: the visitor fills the details the studio needs (type, date, place, cameras) and the form
 * opens WhatsApp with them written out. Nothing is sent to or stored on the site, so no spam protection is needed.
 */
export function WhatsAppBookingForm({ number, messageLink }: { number: string | null; messageLink: string | null }) {
  const id = useId();
  const [error, setError] = useState("");
  const [occasion, setOccasion] = useState("");
  const field = "min-h-11 w-full rounded-sm border border-hairline bg-surface px-3 text-base text-ivory placeholder:text-ivory-muted focus:border-gold focus:outline-none";
  const label = "flex flex-col gap-1 text-sm text-ivory-muted";

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? "");
    if (!get("eventType") || !get("date")) return setError("اختر نوع المناسبة والموعد.");
    if (get("eventType") === OTHER_OCCASION && !get("otherOccasion").trim()) return setError("اكتب المناسبة التي تريدها.");
    const text = bookingMessage({
      name: get("name"),
      eventType: get("eventType"),
      otherOccasion: get("otherOccasion"),
      date: get("date"),
      place: get("place"),
      cameras: get("cameras"),
      services: fd.getAll("services").map(String),
      notes: get("notes"),
    });
    const href = whatsappHref({ number, messageLink, text });
    if (!href) return setError("رقم الواتساب غير متوفر حالياً.");
    setError("");
    window.open(href, "_blank", "noopener,noreferrer");
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" data-booking-form noValidate>
      <label className={label} htmlFor={`${id}-type`}>
        نوع المناسبة *
        <select
          id={`${id}-type`}
          name="eventType"
          required
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          aria-describedby={occasion === FULL_PACKAGE ? `${id}-includes` : undefined}
          className={field}
        >
          <option value="" disabled>
            اختر
          </option>
          {OCCASIONS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        {occasion === FULL_PACKAGE ? (
          <span id={`${id}-includes`} className="text-xs">
            يتضمن: {FULL_PACKAGE_INCLUDES.join("، ")}
          </span>
        ) : null}
      </label>
      {occasion === OTHER_OCCASION ? (
        <label className={`${label} sm:col-span-2`} htmlFor={`${id}-other`}>
          اكتب المناسبة التي تريدها *
          <input id={`${id}-other`} name="otherOccasion" required maxLength={120} className={field} />
        </label>
      ) : null}
      <label className={label} htmlFor={`${id}-date`}>
        الموعد *
        <input id={`${id}-date`} name="date" type="date" required className={field} />
      </label>
      <label className={`${label} sm:col-span-2`} htmlFor={`${id}-place`}>
        المكان (البلدة والقاعة)
        <input id={`${id}-place`} name="place" maxLength={120} className={field} />
      </label>
      <label className={label} htmlFor={`${id}-cams`}>
        عدد الكاميرات
        <input id={`${id}-cams`} name="cameras" type="number" min={1} max={10} inputMode="numeric" className={field} />
      </label>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-sm text-ivory-muted">الخدمات</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {SERVICES.map((s) => (
            <label key={s} className="inline-flex min-h-11 items-center gap-2">
              <input type="checkbox" name="services" value={s} className="size-5 accent-gold" />
              {s}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label} htmlFor={`${id}-name`}>
        الاسم
        <input id={`${id}-name`} name="name" maxLength={80} autoComplete="name" className={field} />
      </label>
      <label className={`${label} sm:col-span-2`} htmlFor={`${id}-notes`}>
        ملاحظات
        <textarea id={`${id}-notes`} name="notes" rows={3} maxLength={500} className={`${field} py-2`} />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-[#f0a0a0] sm:col-span-2">
          {error}
        </p>
      ) : null}
      <button type="submit" className="min-h-12 rounded-sm bg-gold px-6 font-semibold text-night-deep hover:opacity-90 sm:col-span-2">
        أرسل الطلب على واتساب
      </button>
    </form>
  );
}
