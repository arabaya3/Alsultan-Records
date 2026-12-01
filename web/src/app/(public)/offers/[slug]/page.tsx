import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { JsonLd } from "@/components/ui/JsonLd";
import { OfferDetails } from "@/components/offers/OfferDetails";
import { Section } from "@/components/ui/Layout";
import { ErrorState } from "@/components/ui/States";
import { bookingHref } from "@/features/public-content/contact";
import { getBusinessSettings } from "@/features/public-content/queries";
import { stripEmoji } from "@/lib/strip-emoji";
import { offerDatesLabel, offerPeriodLabel, offerPriceLabel, offerWhatsappText, type Offer } from "@/features/public-content/cms-model";
import { getActiveOffers, getOfferBySlug, getPublishedPackages } from "@/features/public-content/cms-queries";
import { photoUrl } from "@/features/public-content/gallery-model";
import { breadcrumbJsonLd, metaDescription, pageMetadata } from "@/features/public-content/seo";
import { SITE_NAME_AR, siteUrl } from "@/features/public-content/site";
import { OFFER_SLUG, offerPath, packagePath } from "@/lib/site-targets";
import { bidiDir } from "@/lib/bidi";

async function load(slug: string) {
  return OFFER_SLUG.test(slug) ? getOfferBySlug(slug) : ({ status: "ok", data: null } as const);
}

export async function generateMetadata({ params }: PageProps<"/offers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const res = await load(slug);
  const o = res.status === "ok" ? res.data : null;
  if (!o) return { title: "العروض", robots: { index: false } };
  return pageMetadata({
    title: o.title,
    description: metaDescription(o.description, `${o.title} — عرض من ${SITE_NAME_AR}.`),
    path: offerPath(o.slug),
    image: o.image_photo_id ? photoUrl(o.image_photo_id, "display") : null,
  });
}

/** schema.org Offer — only when the owner shows a price (never an invented one). */
function offerJsonLd(o: Offer): Record<string, unknown> | null {
  if (!o.show_price || o.display_price_minor == null) return null;
  return {
    "@context": "https://schema.org",
    "@type": "Offer",
    name: o.title,
    ...(o.description ? { description: o.description } : {}),
    url: new URL(offerPath(o.slug), siteUrl()).toString(),
    price: (o.display_price_minor / 100).toFixed(2),
    priceCurrency: o.currency,
    ...(o.starts_on ? { validFrom: o.starts_on } : {}),
    ...(o.ends_on ? { validThrough: o.ends_on } : {}),
    seller: { "@type": "LocalBusiness", name: SITE_NAME_AR },
  };
}

/** Summary row of the sticky aside (label + value, a hairline above; the first one a strong line). */
function Row({ k, children, first = false }: { k: string; children: React.ReactNode; first?: boolean }) {
  return (
    <div className={`border-t pt-4 ${first ? "border-deep-ink" : "border-[rgb(22_27_41/0.18)]"}`}>
      <div className="text-[13px] text-stone-muted">{k}</div>
      <div className="text-[17px] font-medium lg:text-[19px]">{children}</div>
    </div>
  );
}

async function OfferView({ params }: { params: PageProps<"/offers/[slug]">["params"] }) {
  const { slug } = await params;
  const res = await load(slug);
  if (res.status === "unavailable") {
    return (
      <Section>
        <ErrorState action={<ButtonLink href="/offers">كل العروض</ButtonLink>} />
      </Section>
    );
  }
  const o = res.data;
  if (!o) notFound(); // draft, archived, expired or not started → 404
  const name = stripEmoji(o.title);
  const price = offerPriceLabel(o);
  const dates = offerDatesLabel(o);
  const period = offerPeriodLabel(o);
  const pk = o.package_id ? await getPublishedPackages() : null;
  const pkg = pk?.status === "ok" ? pk.data.find((p) => p.id === o.package_id) : undefined;
  const ld = offerJsonLd(o);
  const settings = await getBusinessSettings();
  const wa = bookingHref(settings.status === "ok" ? settings.data : null, offerWhatsappText(o));
  const cta = (cls: string) =>
    wa ? (
      <a href={wa} target="_blank" rel="noopener noreferrer" data-whatsapp-cta="" className={`v2-btn ${cls}`}>
        اسأل عن العرض على واتساب
      </a>
    ) : (
      <Link href="/contact" className={`v2-btn ${cls}`}>تواصل معنا</Link>
    );
  return (
    <article data-offer={o.slug}>
      {ld ? <JsonLd data={ld} /> : null}
      <JsonLd data={breadcrumbJsonLd([{ name: "الرئيسية", path: "/" }, { name: "العروض", path: "/offers" }, { name: o.title, path: offerPath(o.slug) }])} />
      <section data-page-head className="mx-auto max-w-[1280px] px-5 pt-8 pb-8 lg:px-10 lg:pt-[78px] lg:pb-[72px]">
        <Link href="/offers" className="inline-flex min-h-6 items-center text-sm text-ivory-muted no-underline hover:text-gold">
          → العروض
        </Link>
        <div data-reveal="up" className="mt-5 flex items-center gap-2 text-sm text-gold">
          <span aria-hidden="true" className="size-2 rounded-full bg-henna-dark" />
          {o.pinned_home ? "عرض مميز" : "عرض محدود"} · جارٍ الآن
        </div>
        <h1 data-reveal="up" data-delay="80" className="mt-2 mb-0 font-amiri text-[34px] leading-[1.3] font-bold lg:text-[80px] lg:leading-[1.2]">
          <bdi dir={bidiDir(name)} className="break-words">{name}</bdi>
        </h1>
        {/* Phones: the summary sits under the title. */}
        {period || dates ? (
          <dl data-offer-meta className="m-0 mt-5 grid grid-cols-2 gap-3 border-t border-[rgb(237_230_214/0.14)] pt-4 text-[15px] lg:hidden">
            {period ? (
              <div>
                <dt className="text-xs text-ivory-muted">الفترة</dt>
                <dd className="m-0">{period}</dd>
              </div>
            ) : null}
            {dates ? (
              <div>
                <dt className="text-xs text-ivory-muted">مدة العرض</dt>
                <dd className="m-0">{dates}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </section>
      <section data-tone="ivory" className="bg-stone text-deep-ink">
        <div className="mx-auto grid max-w-[1280px] items-start gap-10 px-5 pt-8 pb-28 lg:grid-cols-[8fr_4fr] lg:gap-20 lg:px-10 lg:pt-[72px] lg:pb-[140px]">
          <div className="min-w-0">
            {o.description ? (
              <>
                <h2 className="m-0 font-sans text-[15px] font-normal text-stone-muted">تفاصيل العرض</h2>
                <div className="mt-4">
                  <OfferDetails text={o.description} />
                </div>
              </>
            ) : null}
            {o.items.length ? (
              <div className={o.description ? "mt-8" : ""}>
                <h2 className="m-0 font-sans text-[15px] font-normal text-stone-muted">يشمل العرض</h2>
                <ul data-offer-items className="m-0 mt-4 grid list-none gap-x-12 gap-y-2.5 border-t border-[rgb(22_27_41/0.2)] p-0 pt-5 text-base sm:grid-cols-2">
                  {o.items.map((it, i) => (
                    <li key={i} className="flex gap-2.5 break-words">
                      <span aria-hidden="true" className="font-semibold text-gold-deep before:content-['✓']" />
                      <span className="min-w-0">{it}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {o.terms ? (
              <div className="mt-10 border-t border-[rgb(22_27_41/0.2)] pt-5">
                <h2 className="m-0 font-sans text-[15px] font-normal text-stone-muted">الشروط</h2>
                <p data-offer-terms className="mt-2 mb-0 whitespace-pre-line break-words text-stone-body">
                  {o.terms}
                </p>
              </div>
            ) : null}
          </div>
          <aside className="flex flex-col gap-5 lg:sticky lg:top-[104px]">
            {/* The owner's offer image («العروض» in the admin), whole, above the summary. */}
            {o.image_photo_id ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl(o.image_photo_id, "display")} alt="" decoding="async" className="block max-h-[70vh] w-full bg-night-2 object-contain" />
            ) : null}
            {price ? (
              <Row k="السعر" first>
                <span data-offer-price>{price}</span>
              </Row>
            ) : null}
            {period ? (
              <Row k="الفترة" first={!price}>
                <span data-offer-period>{period}</span>
              </Row>
            ) : null}
            {dates ? (
              <Row k="مدة العرض" first={!price && !period}>
                <span data-offer-dates>{dates}</span>
              </Row>
            ) : null}
            {pkg ? (
              <Row k="العرض على بكج" first={!price && !period && !dates}>
                <span data-offer-package>
                  <Link href={packagePath(pkg.slug)} className="font-medium text-gold-deep">
                    <bdi dir={bidiDir(pkg.title)}>{stripEmoji(pkg.title)}</bdi>
                  </Link>
                </span>
              </Row>
            ) : null}
            <div className="mt-2 hidden lg:block">{cta("w-full")}</div>
          </aside>
        </div>
      </section>
      {/* Phones: the single primary button as a sticky bottom bar. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[rgb(20_26_40/0.12)] bg-paper px-5 pt-3 pb-5 lg:hidden">{cta("w-full")}</div>
    </article>
  );
}

/**
 * Prerender the offers that are active at build time, so a visit gets the finished page from the cache instead of
 * the shell plus a per-request render (≈1 s on Vercel). Offers published later still render on demand; expired ones
 * are 404 in the proxy and revalidate with the date-bound cache life. Cache Components needs at least one entry,
 * so with no active offers a placeholder that never matches OFFER_SLUG is returned (it renders the 404).
 */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  const res = await getActiveOffers();
  const slugs = res.status === "ok" ? res.data.map((o) => o.slug).filter((s) => OFFER_SLUG.test(s)) : [];
  return slugs.length ? slugs.map((slug) => ({ slug })) : [{ slug: NO_OFFER_PLACEHOLDER }];
}
const NO_OFFER_PLACEHOLDER = "_none";

// Resolve before streaming so expired/unknown offers get a real 404 (the proxy guard also checks).
export const instant = false;

export default async function Page({ params }: PageProps<"/offers/[slug]">) {
  return <OfferView params={params} />;
}
