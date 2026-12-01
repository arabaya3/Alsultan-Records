import { PageHead } from "@/components/ui/PageHead";
import { pageMetadata } from "@/features/public-content/seo";

export const metadata = pageMetadata({
  title: "الشروط والأحكام",
  description: "الشروط العامة لاستخدام موقع ستوديو وتسجيلات السلطان وطلبات الحجز.",
  path: "/terms",
});

/*
 * LEGAL DRAFT — PENDING LOCAL LEGAL REVIEW.
 * Not reviewed by a lawyer. Commercial terms (deposits, cancellations, delivery times) are
 * deliberately NOT stated here — they belong in each signed contract. The owner must have this
 * page reviewed before launch. Tracked in docs/public-site-notes.md ("Legal pages").
 */
export default function TermsPage() {
  return (
    <>
      <PageHead title="الشروط والأحكام" />
      {/* Redesign v2: not redrawn — the same text on a light stone body in a 760px column. */}
      <section data-tone="ivory" className="bg-stone text-deep-ink">
        <div className="prose-ar mx-auto max-w-[760px] px-5 pt-8 pb-14 text-lg leading-loose text-stone-body lg:pt-[72px] lg:pb-[140px] [&_h2]:font-amiri [&_h2]:text-2xl [&_h2]:text-deep-ink">
          <h2>طلبات الحجز</h2>
          <p>
            إرسال طلب عبر الموقع هو استفسار وليس حجزاً مؤكداً. يُثبَّت الحجز فقط بعد الاتفاق على التفاصيل
            واعتماد العقد.
          </p>
          <h2>العروض والعقود</h2>
          <p>
            الأسعار والدفعات ومواعيد التسليم وشروط الإلغاء تُحدَّد في العرض والعقد الخاص بكل مناسبة، ويكون
            العقد المعتمد هو المرجع.
          </p>
          <h2>حقوق الأعمال</h2>
          <p>
            تُسلَّم الصور والفيديو لاستخدامك الشخصي. نشر الاستوديو لأي عمل على الموقع يكون فقط بموافقتك.
          </p>
        </div>
      </section>
    </>
  );
}
