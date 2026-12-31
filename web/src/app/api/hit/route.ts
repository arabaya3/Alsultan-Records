import { getPublicClient } from "@/features/public-content/client";
import { clientIp } from "@/features/bookings/public/server";
import { placeOf } from "@/features/site-stats/geo";
import { BOT_UA, statPath } from "@/features/site-stats/path";

/**
 * POST /api/hit {kind: "view" | "booking", path} — one count for today on a public page (site_daily_stats, 0056).
 * On a page view the IP is looked up in memory for a country code and city name only (site_daily_countries
 * 0057, site_daily_cities 0061); the IP is
 * never kept or sent. No cookie, no visitor id. Bots and private pages are not counted. Always 204.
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
  const place = kind === "view" ? placeOf(await clientIp()) : null;
  const ignore = () => undefined;
  await Promise.all([
    sb.rpc("track_hit", { p_kind: kind, p_path: p }).then(ignore, ignore),
    // track_country (0057) and track_city (0061) are not in the generated types yet.
    place ? sb.rpc("track_country" as "track_hit", { p_country: place.country } as never).then(ignore, ignore) : null,
    place?.city
      ? sb.rpc("track_city" as "track_hit", { p_country: place.country, p_city: place.city } as never).then(ignore, ignore)
      : null,
  ]);
  return done;
}
