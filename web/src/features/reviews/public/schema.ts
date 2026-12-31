import { z } from "zod";

/** «أعطينا رأيك»: the public review form (owner, 2026-12-31). The database RPC checks the same limits again. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** Only the first name is kept: nothing beyond it can reach the site. */
export const firstName = (name: string) => oneLine(name).split(" ")[0] ?? "";

export const reviewSchema = z.object({
  name: z
    .string()
    .transform(firstName)
    .pipe(z.string().min(2, "اكتب اسمك الأول").max(40, "الاسم طويل")),
  occasion: z
    .string()
    .transform(oneLine)
    .pipe(z.string().max(60, "اسم المناسبة طويل"))
    .transform((s) => s || null),
  rating: z.coerce.number({ message: "اختر التقييم" }).int("اختر التقييم").min(1, "اختر التقييم").max(5, "اختر التقييم"),
  body: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(5, "اكتب رأيك (5 أحرف على الأقل)").max(1000, "الحد 1000 حرف")),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

export type ReviewFieldErrors = Partial<Record<"name" | "occasion" | "rating" | "body", string>>;
export type ReviewState = { status: "idle" | "ok" | "error"; message?: string; fieldErrors?: ReviewFieldErrors };
