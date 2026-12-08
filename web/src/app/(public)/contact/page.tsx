import { PageHead } from "@/components/ui/PageHead";
import { ErrorState } from "@/components/ui/States";
import { contactItems, type ContactItem } from "@/features/public-content/contact";
import { getBusinessSettings } from "@/features/public-content/queries";
import { pageMetadata } from "@/features/public-content/seo";

export const metadata = pageMetadata({
  title: "تواصل معنا",
  description: "تواصل مع ستوديو وتسجيلات السلطان على واتساب أو بالهاتف للاستفسار عن مناسبتك.",
  path: "/contact",
});

const ACTION: Partial<Record<ContactItem["key"], string>> = { whatsapp: "راسلنا", phone: "اتصل", facebook: "افتح الصفحة", youtube: "افتح القناة", instagram: "افتح الحساب", email: "راسلنا" };

/** The value shown in Amiri 40 (from business_settings): the number for WhatsApp/phone, the page name for Facebook. */
function shown(r: ContactItem, number: string | null): { v: string; ltr: boolean } {
  if (r.key === "whatsapp") return number ? { v: number, ltr: true } : { v: r.label, ltr: false };
  if (r.key === "phone" || r.key === "email") return { v: r.label, ltr: true };
  if ((r.key === "facebook" || r.key === "instagram") && r.href) {
    try {
      const seg = new URL(r.href).pathname.split("/").filter(Boolean).pop();
      if (seg) return { v: decodeURIComponent(seg), ltr: true };
    } catch {
      // not a parsable URL: fall back to the label
    }
    return { v: r.label, ltr: false };
  }
  if (r.key === "youtube") return { v: "قناة الاستوديو", ltr: false };
  return { v: r.label, ltr: false };
}

/**
 * Contact, redesign v2: H1 «تواصل معنا», lead; stone area with one row per channel `3fr 6fr 3fr` — label | value in
 * Amiri 40 | action «… ←». Every value comes from business_settings; a missing channel is not shown.
 */
export default async function ContactPage() {
  const settings = await getBusinessSettings();
  const s = settings.status === "ok" ? settings.data : null;
  const rows = contactItems(s);
  const number = s?.whatsapp?.trim() || s?.phone?.trim() || null;
  return (
    <>
      <PageHead title="تواصل معنا" lead="ستوديو وتسجيلات السلطان، من ميثلون – جنين." />
      <section data-tone="ivory" className="bg-stone text-deep-ink">
        <div className="mx-auto max-w-[1280px] px-5 pt-8 pb-14 lg:px-10 lg:pt-[72px] lg:pb-[140px]">
          {settings.status === "unavailable" ? (
            <ErrorState body="تعذّر تحميل بيانات التواصل الآن. حاول مرة أخرى بعد قليل." />
          ) : rows.length ? (
            <ul data-contact-rows className="m-0 list-none border-t border-deep-ink p-0">
              {rows.map((r) => {
                const v = shown(r, number);
                const inner = (
                  <>
                    <span className="text-[15px] text-stone-muted">{r.name}</span>
                    <span dir={v.ltr ? "ltr" : undefined} className="min-w-0 font-amiri text-[26px] leading-[1.2] font-bold break-words [overflow-wrap:anywhere] lg:text-right lg:text-[40px]">
                      {v.v}
                    </span>
                    {r.href ? <span className="font-medium text-gold-deep lg:text-left">{ACTION[r.key] ?? "افتح"} ←</span> : <span />}
                  </>
                );
                const cls = "grid gap-2 border-b border-[rgb(22_27_41/0.14)] py-6 lg:grid-cols-[3fr_6fr_3fr] lg:items-baseline lg:gap-6 lg:py-7";
                return (
                  <li key={r.key} className="v2-row">
                    {r.href ? (
                      <a
                        href={r.href}
                        className={`${cls} text-deep-ink no-underline hover:text-deep-ink`}
                        {...(r.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        {...(r.key === "whatsapp" ? { "data-whatsapp-cta": "" } : {})}
                      >
                        {inner}
                      </a>
                    ) : (
                      <div className={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-lg text-stone-muted">بيانات التواصل غير متوفرة حالياً.</p>
          )}
        </div>
      </section>
    </>
  );
}
