/** Arabic-tolerant search text: no diacritics or tatweel, one alef, ه for ة, ي for ى, lower-case Latin. */
export function normalizeSearch(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Every word of the query appears somewhere in the text (order free: «عمران 2026» finds «… عمران … 2026»). */
export function matchesSearch(haystack: string, query: string): boolean {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const h = normalizeSearch(haystack);
  return words.every((w) => h.includes(w));
}
