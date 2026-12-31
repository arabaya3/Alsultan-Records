import { PageHead } from "@/components/ui/PageHead";
import { pageMetadata } from "@/features/public-content/seo";

export const metadata = pageMetadata({
  title: "سياسة الخصوصية",
  description: "كيف يتعامل ستوديو وتسجيلات السلطان مع بياناتك وصور مناسبتك.",
  path: "/privacy",
});

/*
 * LEGAL DRAFT — PENDING LOCAL LEGAL REVIEW.
 * This text was written as a reasonable starting point and has NOT been reviewed by a
 * lawyer familiar with Palestinian law. The owner must have it reviewed before launch.
 * Tracked in docs/public-site-notes.md ("Legal pages").
 */
export default function PrivacyPage() {
  return (
    <>
      <PageHead title="سياسة الخصوصية" />
      {/* Redesign v2: not redrawn — the same text on a light stone body in a 760px column. */}
      <section data-tone="ivory" className="bg-stone text-deep-ink">
        <div className="prose-ar mx-auto max-w-[760px] px-5 pt-8 pb-14 text-lg leading-loose text-stone-body lg:pt-[72px] lg:pb-[140px] [&_h2]:font-amiri [&_h2]:text-2xl [&_h2]:text-deep-ink">
          <h2>ما البيانات التي نجمعها</h2>
          <p>
            عند تواصلك معنا على واتساب أو بالهاتف نستخدم ما ترسله بنفسك: الاسم، رقم الهاتف، نوع المناسبة
            وتاريخها ومكانها، وأي ملاحظات. الفيديوهات على الموقع تُعرض عبر مشغّل YouTube بوضع الخصوصية المحسّن، ولا
            يُحمَّل المشغّل إلا عندما تضغط على الفيديو.
          </p>
          <h2>لماذا نستخدمها</h2>
          <ul>
            <li>للتواصل معك بخصوص طلبك ومناسبتك.</li>
            <li>لتحضير العروض والعقود وتسليم الصور والفيديو.</li>
            <li>لحماية الموقع من الاستخدام المسيء.</li>
          </ul>
          <h2>صور مناسبتك</h2>
          <p>
            صورك وفيديوهاتك خاصة وتُسلَّم لك بالطريقة المتفق عليها. لا ننشر أي مناسبة على الموقع إلا
            بموافقتك، ويمكنك سحب الموافقة متى شئت فنزيلها من الموقع.
          </p>
          <h2>المشاركة مع أطراف أخرى</h2>
          <p>لا نبيع بياناتك. نستخدم مزوّدي خدمات تقنية للاستضافة والتخزين فقط بالقدر اللازم لتشغيل الخدمة.</p>
          <h2>إحصائيات الزيارات</h2>
          <p>
            نعدّ زيارات صفحات الموقع يومياً، ومن أي بلد ومدينة تقريباً، بدون ملفات تعريف الارتباط وبدون حفظ عنوان IP
            أو أي بيانات تعرّف بك: يُحفظ فقط عدد الزيارات لكل صفحة ولكل بلد ومدينة.{" "}
            <span dir="ltr">
              <a href="https://db-ip.com" rel="noopener">IP Geolocation by DB-IP</a>
            </span>
          </p>
          <h2>حقوقك</h2>
          <p>يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها بالتواصل معنا.</p>
        </div>
      </section>
    </>
  );
}
