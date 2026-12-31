"use server";

import { refresh, updateTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";
import { createClient } from "@/lib/supabase/server";
import { guard, ADMIN_ROLES } from "@/features/admin/guard";
import { pick } from "@/features/admin/query";
import { dbMessage, fail, FORBIDDEN, isUuid, ok, str, type ActionResult } from "@/features/admin/result";

/** Moderate one or many reviews; per-item results are reported. */
export async function moderateReviews(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const status = pick(str(fd, "status"), ["approved", "rejected", "pending"] as const);
  const ids = fd.getAll("ids").map(String).filter(isUuid).slice(0, 100);
  if (!status || !ids.length) return fail("اختر تقييماً واحداً على الأقل.");
  const sb = await createClient();
  let okCount = 0;
  let firstError = "";
  for (const id of ids) {
    const { error, count } = await sb.from("reviews").update({ status }, { count: "exact" }).eq("id", id);
    if (!error && count) okCount++;
    else if (!firstError) firstError = dbMessage(error);
  }
  if (okCount) updateTag(TAGS.reviews); // public pages cache approved reviews (cacheLife "hours")
  refresh();
  const word = status === "approved" ? "نُشر" : status === "rejected" ? "رُفض" : "أُعيد للمراجعة";
  const msg = `${word} ${okCount} من ${ids.length}.${okCount < ids.length ? ` تعذّر ${ids.length - okCount}: ${firstError}` : ""}`;
  return okCount === ids.length ? ok(msg) : fail(msg);
}

/** Staff add an opinion a customer gave them (with consent). Published at once when «انشره الآن» is ticked. */
export async function addReview(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const name = str(fd, "display_name").replace(/\s+/g, " ").trim();
  const body = str(fd, "body").trim();
  const rating = Number(str(fd, "rating"));
  if (name.length < 2 || name.length > 80) return fail("اكتب اسم صاحب الرأي (2–80 حرفاً).");
  if (body.length < 5 || body.length > 1000) return fail("اكتب الرأي (5–1000 حرف).");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail("اختر التقييم من 1 إلى 5.");
  if (fd.get("consent") !== "on") return fail("أكّد أن صاحب الرأي وافق على نشره.");
  const status = fd.get("publish") === "on" ? "approved" : "pending";
  const sb = await createClient();
  const { error } = await sb.from("reviews").insert({ display_name: name, body, rating, status } as never);
  if (error) return fail(dbMessage(error));
  if (status === "approved") updateTag(TAGS.reviews);
  refresh();
  return ok(status === "approved" ? "أُضيف الرأي ونُشر." : "أُضيف الرأي للمراجعة.");
}

/** Delete a review for good (spam, or the customer asked). Approved ones leave the site at once. */
export async function deleteReview(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!(await guard(ADMIN_ROLES))) return FORBIDDEN;
  const id = str(fd, "id");
  if (!isUuid(id)) return fail("طلب غير صالح.");
  const sb = await createClient();
  const { error, count } = await sb.from("reviews").delete({ count: "exact" }).eq("id", id);
  if (error) return fail(dbMessage(error));
  if (!count) return fail("التقييم غير موجود.");
  updateTag(TAGS.reviews);
  refresh();
  return ok("حُذف التقييم.");
}
