import type { ReviewRow } from "@/features/public-content/schema";

/**
 * «آراء زبائننا» (owner request 2026-12-30): approved reviews only (customers' own words, or ones staff added with
 * the customer's consent in «التقييمات»). Nothing is rendered when there is none: no placeholder text on the site.
 */
export function HomeReviews({ reviews }: { reviews: ReviewRow[] }) {
  if (!reviews.length) return null;
  return (
    <section data-home-section="reviews" aria-labelledby="reviews-title" className="px-5 py-20 lg:px-[120px] lg:py-28">
      <div className="mx-auto max-w-[1200px]">
        <h2 id="reviews-title" data-reveal="up" className="m-0 font-amiri text-[32px] font-bold lg:text-[48px]">
          آراء زبائننا
        </h2>
        <ul className="m-0 mt-10 grid list-none gap-6 p-0 md:grid-cols-2 lg:grid-cols-3">
          {reviews.map((r) => (
            <li key={r.id} data-reveal="up" className="flex flex-col gap-4 border border-[rgb(237_230_214/0.14)] bg-surface p-6">
              <p className="m-0 text-gold" aria-label={`التقييم ${r.rating} من 5`}>
                <span aria-hidden="true">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
              </p>
              <blockquote className="m-0 text-lg leading-relaxed whitespace-pre-line text-ivory">{r.body}</blockquote>
              {r.display_name ? <p className="m-0 mt-auto text-sm font-medium text-ivory-muted">— {r.display_name}</p> : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
