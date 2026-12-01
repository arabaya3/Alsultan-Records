import Link from "next/link";
import { packagePriceLine, type Package } from "@/features/public-content/cms-model";
import { bidiDir } from "@/lib/bidi";
import { stripEmoji } from "@/lib/strip-emoji";
import { PackageCompareMobile } from "./PackageCompareMobile";

/** An active offer linked to a package (offers.package_id). */
export type PkgOffer = { title: string; href: string };

const ASK = "السعر عند الاستفسار";
const priceText = (p: Package) => {
  const line = packagePriceLine(p);
  return line?.kind === "price" ? line.label : ASK;
};
/** Features of a package as the design lists them: its items, then the gift line. */
export const featuresOf = (p: Package) => [...p.items, ...(p.gift ? [`الهدية: ${p.gift}`] : [])];

const Dot = () => <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-henna" />;

function Ask({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" data-whatsapp-cta="" className="text-[15px] font-medium text-gold-deep no-underline hover:text-deep-ink">
      استفسر عن هذا البكج ←
    </a>
  );
}

/**
 * «العرسان»-style comparison (redesign v2): `300px + one column per package`; header cells name, description, price
 * slot and the offer link when an offer applies; rows = the union of the packages' features with ✓ (Gold deep) or —;
 * last row «استفسر عن هذا البكج ←» (each package's own WhatsApp message). Phones: a segmented selector, one card.
 */
export function PackageCompare({ items, offers, asks }: { items: Package[]; offers: Map<string, PkgOffer>; asks: Map<string, string | null> }) {
  const rows: string[] = [];
  for (const p of items) for (const f of featuresOf(p)) if (!rows.includes(f)) rows.push(f);
  const cols = `300px repeat(${items.length}, minmax(0, 1fr))`;
  return (
    <>
      <div data-package-compare className="hidden lg:block">
        <div className="grid" style={{ gridTemplateColumns: cols }}>
          <div />
          {items.map((p) => {
            const o = offers.get(p.id);
            return (
              <div key={p.id} id={p.slug} data-package-card={p.slug} className="flex scroll-mt-28 flex-col gap-2 border-r border-[rgb(22_27_41/0.14)] px-7 pb-7">
                <h3 className="m-0 font-amiri text-[28px] leading-[1.35] font-bold">
                  <bdi dir={bidiDir(p.title)}>{stripEmoji(p.title)}</bdi>
                  {p.featured ? <span data-package-featured className="ms-2 inline-block rounded-full border border-gold-deep px-2 align-middle font-sans text-xs font-medium text-gold-deep">مميّز</span> : null}
                </h3>
                {p.description ? <p className="m-0 text-[15px] leading-[1.65] text-stone-muted">{p.description}</p> : null}
                <div className="flex-1" />
                <div data-package-price className="font-semibold">{priceText(p)}</div>
                {o ? (
                  <Link href={o.href} data-package-offer className="flex items-center gap-2 self-start text-sm text-gold-deep no-underline hover:text-deep-ink">
                    <Dot />
                    عليه عرض: {stripEmoji(o.title)} ←
                  </Link>
                ) : null}
              </div>
            );
          })}
        </div>
        {rows.map((r) => (
          <div key={r} className="v2-row grid border-t border-[rgb(22_27_41/0.14)]" style={{ gridTemplateColumns: cols }}>
            <div className="py-4 text-base">{r}</div>
            {items.map((p) => {
              const has = featuresOf(p).includes(r);
              return (
                <div key={p.id} className={`border-r border-[rgb(22_27_41/0.14)] px-7 py-4 font-semibold ${has ? "text-gold-deep" : "text-[#a39b8a]"}`}>
                  <span aria-hidden="true">{has ? "✓" : "—"}</span>
                  <span className="sr-only">{has ? "مشمول" : "غير مشمول"}</span>
                </div>
              );
            })}
          </div>
        ))}
        <div className="grid border-t border-[rgb(22_27_41/0.14)]" style={{ gridTemplateColumns: cols }}>
          <div />
          {items.map((p) => (
            <div key={p.id} className="border-r border-[rgb(22_27_41/0.14)] px-7 pt-6">
              <Ask href={asks.get(p.id) ?? null} />
            </div>
          ))}
        </div>
      </div>
      <div className="lg:hidden">
        <PackageCompareMobile
          packages={items.map((p) => ({
            id: p.id,
            slug: p.slug,
            name: stripEmoji(p.title),
            desc: p.description,
            price: priceText(p),
            features: featuresOf(p),
            offer: offers.get(p.id) ? { title: stripEmoji(offers.get(p.id)!.title), href: offers.get(p.id)!.href } : null,
            ask: asks.get(p.id) ?? null,
          }))}
        />
      </div>
    </>
  );
}

/** Other groups (redesign v2): rows `4fr 5fr 3fr` — name + description | ✓ features | price slot + «استفسر». */
export function PackageRows({ items, offers, asks }: { items: Package[]; offers: Map<string, PkgOffer>; asks: Map<string, string | null> }) {
  return (
    <div data-package-rows className="border-t border-deep-ink">
      {items.map((p) => {
        const o = offers.get(p.id);
        const feats = featuresOf(p);
        return (
          <article
            key={p.id}
            id={p.slug}
            data-package-card={p.slug}
            className="grid scroll-mt-28 gap-3 border-b border-[rgb(22_27_41/0.14)] py-6 lg:grid-cols-[4fr_5fr_3fr] lg:items-start lg:gap-6 lg:py-8"
          >
            <div>
              <h3 className="m-0 font-amiri text-[22px] leading-[1.35] font-bold lg:text-[28px]">
                <bdi dir={bidiDir(p.title)}>{stripEmoji(p.title)}</bdi>
                {p.featured ? <span data-package-featured className="ms-2 inline-block rounded-full border border-gold-deep px-2 align-middle font-sans text-xs font-medium text-gold-deep">مميّز</span> : null}
              </h3>
              {p.description ? <p className="mt-1 mb-0 text-[15px] text-stone-muted">{p.description}</p> : null}
              {o ? (
                <Link href={o.href} data-package-offer className="mt-2 inline-flex items-center gap-2 text-sm text-gold-deep no-underline hover:text-deep-ink">
                  <Dot />
                  عليه عرض: {stripEmoji(o.title)} ←
                </Link>
              ) : null}
            </div>
            {feats.length ? (
              <ul data-package-items className="m-0 flex list-none flex-col gap-1.5 p-0 text-base">
                {feats.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <span aria-hidden="true" className="font-semibold text-gold-deep before:content-['✓']" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div />
            )}
            <div className="flex flex-col gap-2 lg:items-end">
              <div data-package-price className="font-semibold">{priceText(p)}</div>
              <Ask href={asks.get(p.id) ?? null} />
            </div>
          </article>
        );
      })}
    </div>
  );
}
