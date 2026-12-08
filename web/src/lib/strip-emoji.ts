/**
 * Redesign v2: emoji are not shown in offer/album/video names (💎 🥇 🥈 🤍 ✨ 🔥 …). Render-time only; the database
 * keeps the owner's text as written. Removes pictographic characters with their variation selectors, ZWJ joiners and
 * skin-tone modifiers, then tidies the spaces left behind.
 */
export function stripEmoji(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu, "")
    .replace(/[️‍]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
