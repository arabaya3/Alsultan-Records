import Link from "next/link";
import type { ReviewRow } from "@/features/public-content/schema";

/**
 * «آراء زبائننا» (owner request 2026-12-30/31): approved reviews only (customers' own words, opinions staff added with
 * the customer's consent, or ones sent from «أعطينا رأيك» and published in «التقييمات»). At most three cards, so the
 * home stays light. With no approved review there is no placeholder text: only the short «أعطينا رأيك» invitation.
 */
export function HomeReviews({ reviews }: { reviews: ReviewRow[] }) {
  const shown = reviews.slice(0, 3);
  const invite = (
    <Link
      href="/review"
      data-home-review-link
      className="inline-flex min-h-11 items-center rounded-sm border border-gold/70 px-5 text-base font-medium text-gold transition-colors hover:border-gold hover:bg-gold/10"
    >
      أعطينا رأيك
    </Link>
  );
  if (!shown.length)
    return (
      <section data-home-section="reviews" aria-label="أعطينا رأيك" className="px-5 py-12 lg:px-[120px]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4">
          <p className="m-0 text-lg text-ivory-muted">صوّرنا مناسبتك؟ شاركنا رأيك.</p>
          {invite}
        </div>
      </section>
    );
  return (
    <section data-home-section="reviews" aria-labelledby="reviews-title" className="px-5 py-20 lg:px-[120px] lg:py-28">
      <div className="mx-auto max-w-[1200px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="reviews-title" data-reveal="up" className="m-0 font-amiri text-[32px] font-bold lg:text-[48px]">
            آراء زبائننا
          </h2>
          {invite}
        </div>
        <ul className="m-0 mt-10 grid list-none gap-6 p-0 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => {
            // public submissions store the first name only (migration 0065); staff-added ones show as staff typed them
            const name = r.display_name?.trim() || null;
            return (
              <li key={r.id} data-reveal="up" className="flex flex-col gap-4 border border-[rgb(237_230_214/0.14)] bg-surface p-6">
                <p className="m-0 text-gold" aria-label={`التقييم ${r.rating} من 5`}>
                  <span aria-hidden="true">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                </p>
                <blockquote className="m-0 line-clamp-6 text-lg leading-relaxed whitespace-pre-line text-ivory">{r.body}</blockquote>
                {name || r.occasion ? (
                  <p className="m-0 mt-auto text-sm font-medium text-ivory-muted">
                    {name ? <>— <bdi>{name}</bdi></> : null}
                    {r.occasion ? <span className="font-normal">{name ? " · " : ""}<bdi>{r.occasion}</bdi></span> : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
