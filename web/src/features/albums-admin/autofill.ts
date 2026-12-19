import { SITE_NAME_AR } from "@/features/public-content/site";

/**
 * Suggestions for a NEW album form (owner, 2026-12-19): the category from the words of the title, and the public
 * source name from the source link. Only suggestions: the admin can change either, and existing albums are never
 * changed automatically.
 */

/** Arabic word stem for loose matching: no harakat/tatweel, unified alef/yaa, no «ال», no plural «ات» or final «ة». */
export function stem(word: string): string {
  let w = word
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
  w = w.replace(/^(و|ف|ب|ل)?ال/, "");
  if (w.length > 4 && w.endsWith("ات")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("ه")) w = w.slice(0, -1);
  return w;
}

function words(text: string): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .map(stem)
    .filter((w) => w.length >= 3);
}

/**
 * The category whose title best matches the album title, or "" when nothing matches or two tie. A word shared by
 * several categories (such as «العريس») counts for less than one that names a single category.
 * «حفل زفاف العريس …» → «حفلات الزفاف»; «سهرة العريس …» → «سهرات وتعاليل».
 */
export function guessCategory(title: string, categories: { id: string; title: string }[]): string {
  const have = words(title);
  if (!have.length) return "";
  const match = (w: string) => have.some((h) => h === w || (w.length >= 4 && h.length >= 4 && (h.startsWith(w) || w.startsWith(h))));
  const catWords = categories.map((c) => [...new Set(words(c.title))]);
  const df = new Map<string, number>();
  for (const ws of catWords) for (const w of ws) df.set(w, (df.get(w) ?? 0) + 1);
  let best = "";
  let bestScore = 0;
  let tie = false;
  categories.forEach((c, k) => {
    const score = catWords[k].reduce((n, w) => n + (match(w) ? 1 / df.get(w)! : 0), 0);
    if (score > bestScore + 1e-9) [best, bestScore, tie] = [c.id, score, false];
    else if (score > 0 && Math.abs(score - bestScore) < 1e-9) tie = true;
  });
  return bestScore > 0 && !tie ? best : "";
}

const PLATFORMS: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.watch)$/, "فيسبوك"],
  [/(^|\.)instagram\.com$/, "إنستغرام"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "يوتيوب"],
  [/(^|\.)tiktok\.com$/, "تيك توك"],
];

/** Public source name: «<platform> — <studio>» for a known platform link, otherwise the studio name. */
export function sourceLabelFor(url: string): string {
  let host = "";
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return SITE_NAME_AR;
  }
  const hit = PLATFORMS.find(([re]) => re.test(host));
  return hit ? `${hit[1]} — ${SITE_NAME_AR}` : SITE_NAME_AR;
}
