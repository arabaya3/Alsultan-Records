import Link from "next/link";
import { PackageTabs } from "@/components/packages/PackageTabs";
import { PackageCompare, PackageRows, type PkgOffer } from "@/components/packages/PackagesV2";
import { PageHead } from "@/components/ui/PageHead";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { WhatsAppCta } from "@/components/ui/WhatsAppCta";
import { getActiveOffers, getPublishedPackages } from "@/features/public-content/cms-queries";
import { groupPackages, packageWhatsappText, type Package } from "@/features/public-content/cms-model";
import { bookingHref } from "@/features/public-content/contact";
import { getBusinessSettings } from "@/features/public-content/queries";
import { pageMetadata } from "@/features/public-content/seo";
import { offerPath } from "@/lib/site-targets";

export const metadata = pageMetadata({
  title: "البكجات",
  description: "باقات خدمات ستوديو وتسجيلات السلطان للأعراس والمناسبات: تصوير، أفلام، وDJ.",
  path: "/packages",
});

/** The design draws the grooms' group («العرسان») as a comparison table; every other group as rows. */
const COMPARE = /عرسان|العرسان/;

function Body({ items, label, offers, asks }: { items: Package[]; label: string | null; offers: Map<string, PkgOffer>; asks: Map<string, string | null> }) {
  const compare = !!label && COMPARE.test(label) && items.length >= 2 && items.length <= 4;
  return compare ? <PackageCompare items={items} offers={offers} asks={asks} /> : <PackageRows items={items} offers={offers} asks={asks} />;
}

const Stone = ({ children }: { children: React.ReactNode }) => (
  <section data-tone="ivory" className="bg-stone text-deep-ink">
    <div className="mx-auto max-w-[1280px] px-5 pt-8 pb-14 lg:px-10 lg:pt-[72px] lg:pb-[140px]">{children}</div>
  </section>
);

/**
 * Packages, redesign v2: label, H1 «بكج يناسب مناسبتك.», the existing intro; group tabs with counts in the dark head;
 * the stone area shows the grooms' group as a comparison table and the others as rows. Each package keeps its own
 * WhatsApp message (text link «استفسر عن هذا البكج ←»); `/packages#<slug>` opens the group that holds it.
 */
export default async function PackagesPage() {
  const [res, offersRes, settings] = await Promise.all([getPublishedPackages(), getActiveOffers(), getBusinessSettings()]);
  const s = settings.status === "ok" ? settings.data : null;
  const groups = res.status === "ok" ? groupPackages(res.data) : [];
  const offers = new Map<string, PkgOffer>();
  for (const o of offersRes.status === "ok" ? offersRes.data : []) {
    if (o.package_id && !offers.has(o.package_id)) offers.set(o.package_id, { title: o.title, href: offerPath(o.slug) });
  }
  const asks = new Map<string, string | null>((res.status === "ok" ? res.data : []).map((p) => [p.id, bookingHref(s, packageWhatsappText(p))]));
  const head = (
    <PageHead
      label="البكجات"
      title={
        <>
          <span className="sr-only">البكجات: </span>بكج يناسب مناسبتك.
        </>
      }
      lead={
        <>
          خدمات واضحة وأسعار بالشيكل. للعروض المؤقتة شوف <Link href="/offers" className="text-gold">صفحة العروض</Link>، وللتفاصيل حسب مناسبتك راسلنا على واتساب.
        </>
      }
    />
  );
  if (res.status === "unavailable" || res.data.length === 0) {
    return (
      <>
        {head}
        <Stone>
          {res.status === "unavailable" ? (
            <ErrorState title="تعذّر تحميل البكجات الآن" action={<WhatsAppCta />} />
          ) : (
            <EmptyState title="لا توجد بكجات منشورة حالياً" body="راسلنا على واتساب ونحكي معك عن مناسبتك والخدمات اللي بتناسبك." action={<WhatsAppCta />} />
          )}
        </Stone>
      </>
    );
  }
  const tabbed = groups.length > 1 && groups.some((g) => g.label);
  return (
    <>
      {head}
      {tabbed ? (
        <PackageTabs
          tabs={groups.map((g, gi) => ({
            key: g.label ?? `other-${gi}`,
            label: g.label ?? "بكجات أخرى",
            count: g.items.length,
            panel: (
              <Stone>
                <h2 className="sr-only">{g.label ?? "بكجات أخرى"}</h2>
                <Body items={g.items} label={g.label} offers={offers} asks={asks} />
              </Stone>
            ),
          }))}
        />
      ) : (
        <Stone>
          <h2 className="sr-only">{groups[0]?.label ?? "البكجات"}</h2>
          <Body items={res.data} label={groups[0]?.label ?? null} offers={offers} asks={asks} />
        </Stone>
      )}
    </>
  );
}
