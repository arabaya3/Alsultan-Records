import Link from "next/link";
import { activeLogoSrc, Logo } from "@/components/brand/Logo";
import { bookingHref, telHref } from "@/features/public-content/contact";
import { getBusinessSettings } from "@/features/public-content/queries";
import { getActiveOffers, getSiteNav } from "@/features/public-content/cms-queries";
import { safeHttp } from "@/features/public-content/seo";

const DEFAULT_LINE = "نوثّق أجمل لحظاتكم بالصوت والصورة";
const quiet = "text-ivory no-underline hover:text-gold";
const faint = "text-ivory-muted no-underline hover:text-gold";

/**
 * Redesign v2 footer: a warm glow from the top; «فرحتك إلها حكاية.», the owner's line (admin «الهوية» tagline, else the
 * design's), the primary WhatsApp button and the phone; then one line with the logo, place, Facebook, YouTube,
 * «تواصل معنا», privacy, terms and ©. Phones: the nav and channels in two columns, © and the legal links last.
 * Every contact value comes from business_settings; a missing one is simply not shown.
 */
export async function Footer() {
  const [settings, nav, offers] = await Promise.all([getBusinessSettings(), getSiteNav(), getActiveOffers()]);
  const s = settings.status === "ok" ? settings.data : null;
  const book = bookingHref(s);
  const facebook = safeHttp(s?.facebook ?? null) ? s!.facebook! : null;
  const youtube = safeHttp(s?.youtube_url ?? null) ? s!.youtube_url! : null;
  const phone = s?.phone ?? null;
  const noOffers = offers.status === "ok" && offers.data.length === 0;
  const pages = nav.header.filter((l) => !(noOffers && l.target === "offers"));
  const line = s?.tagline?.trim() || DEFAULT_LINE;

  return (
    <footer data-site-footer className="relative overflow-hidden text-ivory">
      <div aria-hidden="true" className="v2-glow-footer absolute inset-0" />
      <div className="relative mx-auto max-w-[1280px] px-5 pt-12 pb-7 lg:px-10 lg:pt-[130px] lg:pb-10">
        <div className="lg:text-center">
          <p data-reveal="up" className="m-0 font-amiri text-[28px] leading-[1.2] font-bold lg:text-[88px]">
            فرحتك إلها حكاية.
          </p>
          <p data-reveal="up" data-delay="80" data-footer-tagline className="m-0 text-[15px] text-ivory-muted lg:mt-2 lg:text-[19px]">
            {line}
          </p>
          <div data-reveal="up" data-delay="160" className="mt-5 flex flex-col items-stretch gap-7 lg:mt-9 lg:flex-row lg:items-center lg:justify-center">
            {book ? (
              <a href={book} target="_blank" rel="noopener noreferrer" data-whatsapp-cta="" className="v2-btn lg:px-8">
                تواصل عبر واتساب
              </a>
            ) : null}
            {phone ? (
              <a href={telHref(phone)} dir="ltr" className={`hidden text-lg lg:inline ${quiet}`}>
                {phone}
              </a>
            ) : null}
          </div>
        </div>

        {/* Desktop: one line. */}
        <div className="mt-[110px] hidden items-center gap-9 border-t border-[rgb(236_226_208/0.12)] pt-7 text-sm text-ivory-muted lg:flex">
          <Logo height={56} src={activeLogoSrc(s?.active_logo_id)} />
          <span>ميثلون — جنين</span>
          <div className="flex-1" />
          {facebook ? (
            <a href={facebook} target="_blank" rel="noopener noreferrer" className={quiet}>
              Facebook
            </a>
          ) : null}
          {youtube ? (
            <a href={youtube} target="_blank" rel="noopener noreferrer" className={quiet}>
              YouTube
            </a>
          ) : null}
          <nav aria-label="روابط الصفحة" className="contents">
            <Link href="/contact" className={quiet}>
              تواصل معنا
            </Link>
            <Link href="/privacy" className={faint}>
              الخصوصية
            </Link>
            <Link href="/terms" className={faint}>
              الشروط
            </Link>
          </nav>
          <span>© جميع الحقوق محفوظة</span>
        </div>

        {/* Phones: pages | channels, then © and the legal links. */}
        <div className="mt-8 grid grid-cols-2 gap-3 border-t border-[rgb(237_230_214/0.1)] pt-6 text-[15px] lg:hidden">
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {pages.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={`inline-flex min-h-11 items-center ${quiet}`}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {facebook ? (
              <li>
                <a href={facebook} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center ${quiet}`}>
                  Facebook
                </a>
              </li>
            ) : null}
            {youtube ? (
              <li>
                <a href={youtube} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center ${quiet}`}>
                  YouTube
                </a>
              </li>
            ) : null}
            {phone ? (
              <li>
                <a href={telHref(phone)} dir="ltr" className={`inline-flex min-h-11 items-center ${quiet}`}>
                  {phone}
                </a>
              </li>
            ) : null}
            <li>
              <Link href="/contact" className={`inline-flex min-h-11 items-center ${quiet}`}>
                تواصل معنا
              </Link>
            </li>
          </ul>
        </div>
        <div className="mt-6 flex justify-between text-xs text-ivory-muted lg:hidden">
          <span>© جميع الحقوق محفوظة</span>
          <span>
            <Link href="/privacy" className={`inline-flex min-h-11 items-center ${faint}`}>
              الخصوصية
            </Link>
            {" · "}
            <Link href="/terms" className={`inline-flex min-h-11 items-center ${faint}`}>
              الشروط
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
