export type ReorderItem = { id: string; thumb: string | null; label: string; takenAt?: string | null };

/** New server list (an upload finished, a photo was trashed) merged into the admin's working order: their order is
 *  kept, photos that are gone are dropped, new photos are appended at the end, thumbs/labels are refreshed. */
export function mergeOrder(current: ReorderItem[], items: ReorderItem[]): ReorderItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const kept = current.filter((c) => byId.has(c.id)).map((c) => byId.get(c.id)!);
  const seen = new Set(kept.map((k) => k.id));
  return [...kept, ...items.filter((i) => !seen.has(i.id))];
}

/** «نقل المحدد لأول الألبوم»: the picked photos go first, in their current relative order; the rest follow unchanged. */
export function moveToStart(order: ReorderItem[], picked: ReadonlySet<string>): ReorderItem[] {
  return [...order.filter((o) => picked.has(o.id)), ...order.filter((o) => !picked.has(o.id))];
}

/** Full album order when `leading` ids go first (in their given order); unknown ids are ignored and every other photo
 *  keeps its current relative order after them. Used by the server's renumbering. */
export function leadingOrder(current: readonly string[], leading: readonly string[]): string[] {
  const known = new Set(current);
  const first = [...new Set(leading)].filter((id) => known.has(id));
  const picked = new Set(first);
  return [...first, ...current.filter((id) => !picked.has(id))];
}

/** «اختر الصور التي تريد أن تظهر أولاً» (was «رفع صور العريس»): the photos that lead the album — earlier ones first, then this batch (in upload
 *  order), without duplicates. The result is sent as the leading ids of the album order. */
export function groomFirst(earlier: readonly string[], batch: readonly string[]): string[] {
  return [...new Set([...earlier, ...batch])];
}

/** «ترتيب حسب وقت التصوير»: oldest first; photos without a capture time keep their order after the dated ones. */
export function byTakenAt(order: ReorderItem[]): ReorderItem[] {
  const dated = order.filter((o) => o.takenAt).sort((a, b) => a.takenAt!.localeCompare(b.takenAt!));
  return [...dated, ...order.filter((o) => !o.takenAt)];
}
