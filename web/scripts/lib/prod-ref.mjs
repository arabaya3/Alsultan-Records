// The one place that names the hosted Supabase projects. Every script guard imports from here.
// Production since 2026-11-15 (Vercel NEXT_PUBLIC_SUPABASE_URL): "sultan-records", eu-central-1.
export const PROD_REF = "yoaezarzpcpygsacinkr";
export const PROD_HOST = `${PROD_REF}.supabase.co`;
export const PROD_SUPABASE_URL = `https://${PROD_HOST}`;
// Earlier projects. Never targeted: dyuixzxmmeiypvawzmty was production ("staging" in older scripts) until
// 2026-11-15; peufggxvklpnaytyklgg is the original project.
export const PREVIOUS_REFS = ["dyuixzxmmeiypvawzmty", "peufggxvklpnaytyklgg"];

/** True only for exactly the production project URL (trailing slashes allowed; no look-alike hosts). */
export function isProdUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(String(url).trim());
    return u.protocol === "https:" && u.host === PROD_HOST && (u.pathname === "/" || u.pathname === "");
  } catch {
    return false;
  }
}
