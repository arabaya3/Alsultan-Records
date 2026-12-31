"use client";

import Script from "next/script";
import { useActionState, useEffect, useId, useRef } from "react";
import { submitReview } from "./actions";
import type { ReviewFieldErrors, ReviewState } from "./schema";

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** «أعطينا رأيك»: first name, occasion, 1–5 stars and the opinion. It is published only after the studio reviews it. */
export function ReviewForm({ available = true }: { available?: boolean }) {
  const [state, dispatch, pending] = useActionState<ReviewState, FormData>(submitReview, { status: "idle" });
  const id = useId();
  const doneRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.status === "ok") doneRef.current?.focus();
  }, [state.status]);

  if (state.status === "ok")
    return (
      <p ref={doneRef} tabIndex={-1} role="status" data-review-done className="text-lg outline-none">
        شكراً لك! وصلنا رأيك، وبيظهر على الموقع بعد ما نراجعه.
      </p>
    );

  const errors: ReviewFieldErrors = state.fieldErrors ?? {};
  const field = "min-h-11 w-full rounded-sm border border-hairline bg-surface px-3 text-base text-ivory placeholder:text-ivory-muted focus:border-gold focus:outline-none";
  const label = "flex flex-col gap-1 text-sm text-ivory-muted";
  const err = (k: keyof ReviewFieldErrors) =>
    errors[k] ? (
      <span id={`${id}-${k}-err`} className="text-sm text-[#f0a0a0]">
        {errors[k]}
      </span>
    ) : null;
  const aria = (k: keyof ReviewFieldErrors) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${id}-${k}-err` } : {});

  return (
    <form action={dispatch} className="grid gap-4 sm:grid-cols-2" data-review-form noValidate>
      <label className={label} htmlFor={`${id}-name`}>
        اسمك الأول *
        <input id={`${id}-name`} name="name" required maxLength={80} autoComplete="given-name" className={field} {...aria("name")} />
        {err("name")}
      </label>
      <label className={label} htmlFor={`${id}-occasion`}>
        المناسبة
        <input id={`${id}-occasion`} name="occasion" maxLength={60} placeholder="عرس، خطوبة، تخرّج…" className={field} {...aria("occasion")} />
        {err("occasion")}
      </label>
      <fieldset className="sm:col-span-2" {...(errors.rating ? { "aria-describedby": `${id}-rating-err` } : {})}>
        <legend className="mb-1 text-sm text-ivory-muted">التقييم *</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2" dir="rtl">
          {[5, 4, 3, 2, 1].map((n) => (
            <label key={n} className="inline-flex min-h-11 items-center gap-2">
              <input type="radio" name="rating" value={n} required defaultChecked={n === 5} className="size-5 accent-gold" />
              <span aria-hidden="true" className="text-gold">
                {"★".repeat(n)}
              </span>
              <span className="sr-only">{n} من 5</span>
            </label>
          ))}
        </div>
        {err("rating")}
      </fieldset>
      <label className={`${label} sm:col-span-2`} htmlFor={`${id}-body`}>
        رأيك *
        <textarea id={`${id}-body`} name="body" required minLength={5} maxLength={1000} rows={4} className={`${field} py-2`} {...aria("body")} />
        {err("body")}
      </label>
      {/* honeypot: hidden from people and assistive tech */}
      <input name="website" hidden tabIndex={-1} autoComplete="off" aria-hidden="true" />
      {TURNSTILE_SITE_KEY ? (
        <div className="sm:col-span-2">
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
          <div className="cf-turnstile" data-sitekey={TURNSTILE_SITE_KEY} data-language="ar" />
        </div>
      ) : null}
      <p className="text-sm text-ivory-muted sm:col-span-2">يظهر اسمك الأول ورأيك على الموقع بعد ما نراجعه.</p>
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-sm text-[#f0a0a0] sm:col-span-2">
          {state.message}
        </p>
      ) : null}
      {!available ? (
        <p role="status" className="text-sm text-ivory-muted sm:col-span-2">
          النموذج غير متاح حالياً.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending || !available}
        className="min-h-12 rounded-sm bg-gold px-6 font-semibold text-night-deep hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2"
      >
        {pending ? "جارٍ الإرسال…" : "أرسل رأيك"}
      </button>
    </form>
  );
}
