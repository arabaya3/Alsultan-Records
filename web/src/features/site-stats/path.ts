/** The page a hit counts for: the path only, plus «tab» on /work (photos / videos / promos). Null = not counted. */
export function statPath(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw, "https://x.invalid");
  } catch {
    return null;
  }
  const path = u.pathname.replace(/\/+$/, "") || "/";
  if (path.length > 180 || !/^\/[A-Za-z0-9/_.-]*$/.test(path)) return null;
  if (/^\/(admin|portal|api|auth|login|p\/|r\/)/.test(path)) return null;
  const tab = u.searchParams.get("tab");
  return path === "/work" && tab && /^(photos|videos|promos)$/.test(tab) ? `/work?tab=${tab}` : path;
}

export const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|curl|wget/i;
