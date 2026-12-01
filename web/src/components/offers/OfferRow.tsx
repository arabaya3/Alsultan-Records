import Link from "next/link";
import { offerDatesLabel, offerPeriodLabel, offerPriceLabel, type Offer } from "@/features/public-content/cms-model";
import { offerPath } from "@/lib/site-targets";
import { listPreview } from "@/lib/text-blocks";
import { bidiDir } from "@/lib/bidi";
import { stripEmoji } from "@/lib/strip-emoji";

/** First four items of an offer (its list-shaped description, else its items) and how many more there are. */
export function offerPreview(o: Offer): { items: string[]; more: number } {
  const p = listPreview(o.description, 4);
  if (p) return p;
  return { items: o.items.slice(0, 4), more: Math.max(0, o.items.length - 4) };
}

/**
 * Offer row (redesign v2), 3 columns 5fr 4fr 3fr: «badge · جارٍ الآن» + name (Amiri 56 for the featured one, 40 for the
 * rest) + price slot (the price, or «السعر عند الاستفسار» muted) | first 4 items + «+ N بنود أخرى في التفاصيل» |
 * الفترة, مدة العرض, «عرض التفاصيل ←». Hover background Paper. Every listed offer is active today, so «جارٍ الآن».
 */
export function OfferRow({ offer, featured = false, packageTitle = null }: { offer: Offer; featured?: boolean; packageTitle?: string | null }) {
  const name = stripEmoji(offer.title);
  const price = offerPriceLabel(offer);
  const prev = offerPreview(offer);
  const period = offerPeriodLabel(offer);
  const dates = offerDatesLabel(offer);
  return (
    <Link
      href={offerPath(offer.slug)}
      data-offer-card={offer.slug}
      data-reveal="up"
      className="v2-row grid gap-4 border-b border-[rgb(22_27_41/0.14)] py-7 text-deep-ink no-underline hover:text-deep-ink lg:grid-cols-[5fr_4fr_3fr] lg:gap-12 lg:py-9"
    >
      <div>
        <div className="flex items-center gap-2 text-sm text-gold-deep">
          <span aria-hidden="true" className="size-2 rounded-full bg-henna" />
          <span data-offer-badge>{offer.pinned_home ? "عرض مميز" : "عرض محدود"}</span> · جارٍ الآن
        </div>
        <div className={`mt-1.5 font-amiri leading-[1.25] font-bold ${featured ? "text-[34px] lg:text-[56px]" : "text-[28px] lg:text-[40px]"}`}>
          <bdi dir={bidiDir(name)}>{name}</bdi>
        </div>
        <div data-offer-price className={`mt-1 text-xl font-semibold ${price ? "" : "text-stone-muted"}`}>
          {price ?? "السعر عند الاستفسار"}
        </div>
        {packageTitle ? (
          <div data-offer-package className="mt-1 text-[15px] text-stone-muted">
            على بكج: <bdi dir={bidiDir(packageTitle)}>{stripEmoji(packageTitle)}</bdi>
          </div>
        ) : null}
      </div>
      <div data-offer-preview className="flex flex-col gap-1 text-[15px]">
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {prev.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
        {prev.more ? (
          <span data-offer-more className="text-sm text-stone-muted">
            + {prev.more} بنود أخرى في التفاصيل
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 text-[15px]">
        {period ? (
          <div data-offer-period>
            <div className="text-[13px] text-stone-muted">الفترة</div>
            {period}
          </div>
        ) : null}
        {dates ? (
          <div data-offer-dates>
            <div className="text-[13px] text-stone-muted">مدة العرض</div>
            {dates}
          </div>
        ) : null}
        <div className="flex-1" />
        <div className="font-medium text-gold-deep">عرض التفاصيل ←</div>
      </div>
    </Link>
  );
}
