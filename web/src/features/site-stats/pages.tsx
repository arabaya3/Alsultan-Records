import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { Card, Notice, PageHeader, Table } from "@/features/admin/ui";
import { cityNameAr } from "./cities-ar";
import { countryName, summarize, topCities, topCountries, type CityRow, type CountryRow, type StatRow } from "./summary";

const PAGE_LABEL: Record<string, string> = {
  "/": "الرئيسية",
  "/work": "الأعمال",
  "/work?tab=photos": "ألبومات الصور",
  "/work?tab=videos": "الفيديوهات",
  "/work?tab=promos": "البروموهات",
  "/packages": "البكجات",
  "/offers": "العروض",
  "/book": "الحجز",
  "/contact": "تواصل معنا",
  "/about": "من نحن",
};

/** The last n Hebron days, oldest first («YYYY-MM-DD»). */
function lastDays(n: number, now = new Date()): string[] {
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron" }).format(d);
  return Array.from({ length: n }, (_, i) => fmt(new Date(now.getTime() - (n - 1 - i) * 86_400_000)));
}

/** «الإحصائيات»: last 30 days (Hebron days). Counts only; nothing identifies a visitor. */
export async function SiteStatsPage() {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const days = lastDays(30);
  const sb = await createClient();
  const [{ data, error }, albums, countryRes, cityRes] = await Promise.all([
    sb.from("site_daily_stats" as never).select("day, kind, path, hits").gte("day", days[0]),
    sb.from("photo_albums").select("slug, title"),
    sb.from("site_daily_countries" as never).select("day, country, hits").gte("day", days[0]),
    sb.from("site_daily_cities" as never).select("day, country, city, hits").gte("day", days[0]),
  ]);
  if (error) {
    return (
      <>
        <PageHeader title="الإحصائيات" />
        <Notice tone="gold">الإحصائيات غير مفعّلة بعد على قاعدة البيانات (ملف 0056).</Notice>
      </>
    );
  }
  const s = summarize((data ?? []) as unknown as StatRow[], days);
  const titleOf = new Map(((albums.data ?? []) as { slug: string; title: string }[]).map((a) => [`/work/albums/${a.slug}`, a.title]));
  const label = (p: string) => titleOf.get(p) ?? PAGE_LABEL[p] ?? p;
  const countries = countryRes.error ? null : topCountries((countryRes.data ?? []) as unknown as CountryRow[], 10);
  const cities = cityRes.error ? null : topCities((cityRes.data ?? []) as unknown as CityRow[], 20);
  const max = Math.max(1, ...s.perDay.map((d) => d.views));
  return (
    <>
      <PageHeader title="الإحصائيات" lead="آخر 30 يوماً. أعداد فقط: لا يُحفظ أي شيء يعرّف الزائر." />
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Card title="مشاهدات الصفحات">
          <p className="text-[32px] font-semibold" data-testid="stats-views">{s.views}</p>
        </Card>
        <Card title="ضغطات الحجز والواتساب">
          <p className="text-[32px] font-semibold" data-testid="stats-bookings">{s.bookings}</p>
        </Card>
      </div>
      <Card title="المشاهدات يومياً">
        <ol className="flex h-36 items-end gap-1" aria-label="المشاهدات يومياً">
          {s.perDay.map((d) => (
            <li key={d.day} className="flex-1" title={`${d.day}: ${d.views}`}>
              <span className="block rounded-t-sm bg-adm-gold" style={{ height: `${Math.round((d.views / max) * 128) + 2}px` }} />
              <span className="sr-only">{`${d.day}: ${d.views}`}</span>
            </li>
          ))}
        </ol>
      </Card>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Table head={["الألبومات الأكثر مشاهدة", "مشاهدات"]} empty={!s.topAlbums.length}>
          {s.topAlbums.map((r) => (
            <tr key={r.path}>
              <td><Link href={r.path} target="_blank">{label(r.path)}</Link></td>
              <td>{r.hits}</td>
            </tr>
          ))}
        </Table>
        <Table head={["الصفحات", "مشاهدات"]} empty={!s.topPages.length}>
          {s.topPages.map((r) => (
            <tr key={r.path}>
              <td>{label(r.path)}</td>
              <td>{r.hits}</td>
            </tr>
          ))}
        </Table>
        {cities ? (
          <div>
            <Table head={["المدن", "مشاهدات"]} empty={!cities.length}>
              {cities.map((r) => (
                <tr key={`${r.country}|${r.city}`}>
                  <td>
                    {cityNameAr(r.city)}
                    <span className="text-adm-muted">{` · ${countryName(r.country)}`}</span>
                  </td>
                  <td>{r.hits}</td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-sm text-adm-muted">
              المدينة من عنوان IP تقريبية: شبكات الجوال تظهر غالباً بمدينة الشركة، والقرى تظهر غالباً بأقرب مدينة.
            </p>
          </div>
        ) : (
          <Notice tone="gold">المدن غير مفعّلة بعد على قاعدة البيانات (ملف 0061).</Notice>
        )}
        {countries ? (
          <Table head={["البلدان", "مشاهدات"]} empty={!countries.length}>
            {countries.map((r) => (
              <tr key={r.country}>
                <td>{countryName(r.country)}</td>
                <td>{r.hits}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Notice tone="gold">البلدان غير مفعّلة بعد على قاعدة البيانات (ملف 0057).</Notice>
        )}
        <Table head={["طلبات الحجز من صفحة", "ضغطات"]} empty={!s.bookingPages.length}>
          {s.bookingPages.map((r) => (
            <tr key={r.path}>
              <td>{label(r.path)}</td>
              <td>{r.hits}</td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  );
}
