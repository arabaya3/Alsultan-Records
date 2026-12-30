import { getPublicClient } from "@/features/public-content/client";
import { BOT_UA, statPath } from "@/features/site-stats/path";

/**
 * POST /api/hit {kind: "view" | "booking", path} — one count for today on a public page (site_daily_stats, 0056).
 * Nothing about the visitor is read or kept (no IP, no cookie). Bots and private pages are not counted. Always 204.
 */
export async function POST(req: Request): Promise<Response> {
  const done = new Response(null, { status: 204 });
  if (BOT_UA.test(req.headers.get("user-agent") ?? "")) return done;
  let body: unknown;
  try {
    body = JSON.parse((await req.text()).slice(0, 500));
  } catch {
    return done;
  }
  const { kind, path } = (body ?? {}) as { kind?: unknown; path?: unknown };
  if ((kind !== "view" && kind !== "booking") || typeof path !== "string") return done;
  const p = statPath(path);
  const sb = getPublicClient();
  if (!p || !sb) return done;
  await sb.rpc("track_hit", { p_kind: kind, p_path: p }).then(
    () => undefined,
    () => undefined,
  );
  return done;
}
