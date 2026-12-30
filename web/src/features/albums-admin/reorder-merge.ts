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

/** «ترتيب حسب وقت التصوير»: oldest first; photos without a capture time keep their order after the dated ones. */
export function byTakenAt(order: ReorderItem[]): ReorderItem[] {
  const dated = order.filter((o) => o.takenAt).sort((a, b) => a.takenAt!.localeCompare(b.takenAt!));
  return [...dated, ...order.filter((o) => !o.takenAt)];
}
