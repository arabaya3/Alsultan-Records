"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { clientIp, getFormRpcClient, hashIp } from "@/features/bookings/public/server";
import { turnstileMode, verifyTurnstile } from "@/features/bookings/public/turnstile-policy";
import { reviewSchema, type ReviewFieldErrors, type ReviewState } from "./schema";

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

/**
 * «أعطينا رأيك»: validate, check the visitor is human (Turnstile policy shared with the booking form), then the
 * service-role RPC public_submit_review (migration 0065) stores it as pending, rate-limited per visitor.
 * Nothing shows on the site until an admin publishes it in «التقييمات».
 */
export async function submitReview(_prev: ReviewState, fd: FormData): Promise<ReviewState> {
  // honeypot: people never fill this hidden field
  if (str(fd, "website")) return { status: "ok" };
  const parsed = reviewSchema.safeParse({ name: str(fd, "name"), occasion: str(fd, "occasion"), rating: str(fd, "rating"), body: str(fd, "body") });
  if (!parsed.success) {
    const fieldErrors: ReviewFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const k = issue.path[0] as keyof ReviewFieldErrors;
      if (k && !fieldErrors[k]) fieldErrors[k] = issue.message;
    }
    return { status: "error", message: "راجع الحقول المحددة.", fieldErrors };
  }
  if (turnstileMode() === "unavailable") return { status: "error", message: "النموذج غير متاح حالياً. أرسل لنا رأيك على واتساب." };
  const ip = await clientIp();
  if (!(await verifyTurnstile(str(fd, "cf-turnstile-response") || null, ip))) return { status: "error", message: "تعذّر التحقق من النموذج. أعد المحاولة." };

  const sb = (await getFormRpcClient()) as unknown as SupabaseClient | null;
  let ipHash: string;
  try {
    ipHash = hashIp(ip);
  } catch {
    return { status: "error", message: "الخدمة غير متاحة حالياً. حاول لاحقاً." };
  }
  if (!sb) return { status: "error", message: "الخدمة غير متاحة حالياً. حاول لاحقاً." };
  const d = parsed.data;
  const { error } = await sb.rpc("public_submit_review", { p_name: d.name, p_occasion: d.occasion, p_rating: d.rating, p_body: d.body, p_ip_hash: ipHash });
  if (error) {
    if (error.hint === "rate_limited" || /rate limited/i.test(error.message)) return { status: "error", message: "وصلنا آراء كثيرة من هذا الجهاز اليوم. شكراً لك، جرّب بكرا." };
    return { status: "error", message: "تعذّر إرسال رأيك الآن. حاول مرة أخرى بعد قليل." };
  }
  return { status: "ok" };
}
