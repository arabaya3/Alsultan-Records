import Link from "next/link";
import { OfferRow } from "@/components/offers/OfferRow";
import { PageHead } from "@/components/ui/PageHead";
import { ErrorState } from "@/components/ui/States";
import { getActiveOffers, getPublishedPackages } from "@/features/public-content/cms-queries";
import { pageMetadata } from "@/features/public-content/seo";

export const metadata = pageMetadata({
  title: "العروض",
  description: "العروض المؤقتة الحالية من ستوديو وتسجيلات السلطان للأعراس والمناسبات.",
  path: "/offers",
});

/**
 * Offers, redesign v2: H1 «عروض السلطان.» and lead; stone area «العروض المتاحة» then one row per active offer (owner
 * order: pinned first, the first row larger). The linked package is named while it is published.
 */
export default async function OffersPage() {
  const [res, pk] = await Promise.all([getActiveOffers(), getPublishedPackages()]);
  const pkgTitle = new Map(pk.status === "ok" ? pk.data.map((p) => [p.id, p.title] as const) : []);
  return (
    <>
      <PageHead title="عروض السلطان." lead="عروض لفترة محدودة على مناسباتكم." />
      <section aria-labelledby="offers-available" data-tone="ivory" className="bg-stone text-deep-ink">
        <div className="mx-auto max-w-[1280px] px-5 pt-8 pb-14 lg:px-10 lg:pt-[72px] lg:pb-[140px]">
          <h2 id="offers-available" className="m-0 font-sans text-[15px] font-normal text-stone-muted">
            العروض المتاحة
          </h2>
          {res.status === "unavailable" ? (
            <ErrorState title="تعذّر تحميل العروض الآن" />
          ) : res.data.length === 0 ? (
            <div role="status" className="mt-4 border-t border-deep-ink py-16 text-center">
              <p className="m-0 font-amiri text-[32px] font-bold">لا توجد عروض فعّالة حاليًا.</p>
              <Link href="/packages" className="mt-3 inline-block font-medium text-gold-deep no-underline">
                شاهد البكجات ←
              </Link>
            </div>
          ) : (
            <div data-offer-grid className="mt-4 border-t border-deep-ink">
              {res.data.map((o, i) => (
                <OfferRow key={o.id} offer={o} featured={i === 0} packageTitle={o.package_id ? (pkgTitle.get(o.package_id) ?? null) : null} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
