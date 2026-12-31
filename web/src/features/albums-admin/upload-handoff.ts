/**
 * «ألبوم جديد» → «إنشاء ورفع»: the files chosen on the create form travel to the album editor in memory (same
 * browser tab, client-side navigation), so the upload starts there without choosing them again. A full page
 * reload clears this map — the editor then shows an empty uploader (nothing to resume without the files).
 * `first`: «اختر الصور التي تريد أن تظهر أولاً» — uploaded first and put at the start of the album.
 */
export type Handoff = { first: File[]; files: File[] };
const pending = new Map<string, Handoff>();
export const putHandoff = (albumId: string, files: File[], first: File[] = []) => void pending.set(albumId, { first, files });
export function takeHandoff(albumId: string): Handoff {
  const h = pending.get(albumId) ?? { first: [], files: [] };
  pending.delete(albumId);
  return h;
}
