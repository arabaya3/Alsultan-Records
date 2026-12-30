import { z } from "zod";
import { autoSlug } from "@/lib/slug";

const opt = (max: number, msg: string) => z.string().trim().max(max, msg).nullable();

/** Album form: same limits as the photo_albums CHECK constraints (migration 0015).
 *  Only «العنوان», «تاريخ المناسبة», «الوصف» (owner, 2026-12-30). The slug is made on the server for new albums
 *  (albumSlug); slug, category, source and rights note are never sent on edit, so existing values stay as they are.
 *  No order field: the public order is the publish time (migration 0026); event_date is the optional occasion date
 *  (any past or future day). published_at is set by the database only. */
export const albumFormSchema = z.object({
  title: z.string().trim().min(2, "العنوان قصير جداً").max(160, "العنوان أطول من 160 حرفاً"),
  description: opt(2000, "الوصف أطول من 2000 حرف"),
  event_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "تاريخ غير صالح")
    .nullable(),
});

const ALBUM_SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/;
/** Slug for a new album from its title (photo_albums CHECK: 2–80 chars, starts with a letter or digit). */
export function albumSlug(title: string, date: string | null): string {
  const s = autoSlug(title, "album", date).slice(0, 80).replace(/-+$/g, "");
  return ALBUM_SLUG.test(s) ? s : autoSlug("", "album", date);
}
export type AlbumForm = z.infer<typeof albumFormSchema>;

export function readAlbumForm(fd: FormData) {
  const s = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  return albumFormSchema.safeParse({
    title: s("title"),
    description: s("description") || null,
    event_date: s("event_date") || null,
  });
}

const CATEGORY_SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
export const categoryFormSchema = z.object({
  title: z.string().trim().min(2, "العنوان قصير جداً").max(80, "العنوان أطول من 80 حرفاً"),
  slug: z.string().trim().regex(CATEGORY_SLUG, "المعرّف: أحرف إنجليزية صغيرة وأرقام و - (2–60)"),
  sort_order: z.coerce.number({ message: "الترتيب يجب أن يكون رقماً" }).int().min(-1000).max(100000),
  is_published: z.boolean(),
});

export function readCategoryForm(fd: FormData) {
  const s = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  return categoryFormSchema.safeParse({
    title: s("title"),
    slug: s("slug"),
    sort_order: s("sort_order") || "100",
    is_published: fd.get("is_published") === "on" || fd.get("is_published") === "1",
  });
}

export const altTextSchema = z.string().trim().max(300, "النص البديل أطول من 300 حرف");
