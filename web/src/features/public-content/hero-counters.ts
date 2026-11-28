/**
 * Home hero counters (migration 0042). The owner sets a starting number; it grows by itself with what is published on
 * the site after that moment:  shown = start + (public now − public when the start was set).
 * Hiding or deleting an item lowers "public now" again, so the number goes back. If items that were already public at
 * the start are later removed, the counter never drops below the owner's own starting number. No start → not shown.
 */
export function heroCounter(start: number | null, since: number | null, now: number | null): number | null {
  if (start == null) return null;
  if (since == null || now == null) return start; // no baseline or the count is unavailable: the owner's number as is
  return start + Math.max(0, now - since);
}

/** «12,500+» — Western digits with thousands separators (owner request), read left to right inside RTL text. */
export function heroCounterLabel(n: number): string {
  return `${n.toLocaleString("en-US")}+`;
}
