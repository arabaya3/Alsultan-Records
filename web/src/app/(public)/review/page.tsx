import { Section } from "@/components/ui/Layout";
import { PageHead } from "@/components/ui/PageHead";
import { pageMetadata } from "@/features/public-content/seo";
import { turnstileMode } from "@/features/bookings/public/turnstile-policy";
import { ReviewForm } from "@/features/reviews/public/ReviewForm";

export const metadata = pageMetadata({
  title: "أعطينا رأيك",
  description: "شاركنا رأيك بتصوير مناسبتك مع ستوديو وتسجيلات السلطان.",
  path: "/review",
});

/** «أعطينا رأيك» (owner, 2026-12-31): opinions are stored as pending and shown only after the studio publishes them. */
export default function ReviewPage() {
  return (
    <>
      <PageHead title="أعطينا رأيك" lead="كيف كانت تجربتك معنا؟ رأيك بيساعدنا وبيساعد غيرك يختار." />
      <Section>
        <div className="mx-auto max-w-2xl">
          <ReviewForm available={turnstileMode() !== "unavailable"} />
        </div>
      </Section>
    </>
  );
}
