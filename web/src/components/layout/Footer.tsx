import Link from "next/link";
import { activeLogoSrc, Logo } from "@/components/brand/Logo";
import { telHref } from "@/features/public-content/contact";
import { getBusinessSettings } from "@/features/public-content/queries";
import { getActiveOffers, getSiteNav } from "@/features/public-content/cms-queries";
import { safeHttp } from "@/features/public-content/seo";

const quiet = "text-ivory no-underline hover:text-gold";
const faint = "text-ivory-muted no-underline hover:text-gold";

/**
 * Redesign v2 footer (the closing «فرحتك إلها حكاية.» block with WhatsApp and the phone was removed by the owner,
 * 2026-12-18): one line with the logo, place, Facebook, YouTube,
 * «تواصل معنا», privacy, terms and ©. Phones: the nav and channels in two columns, © and the legal links last.
 * Every contact value comes from business_settings; a missing one is simply not shown.
 */
export async function Footer() {
  const [settings, nav, offers] = await Promise.all([getBusinessSettings(), getSiteNav(), getActiveOffers()]);
  const s = settings.status === "ok" ? settings.data : null;
  const facebook = safeHttp(s?.facebook ?? null) ? s!.facebook! : null;
  const youtube = safeHttp(s?.youtube_url ?? null) ? s!.youtube_url! : null;
  const phone = s?.phone ?? null;
  const noOffers = offers.status === "ok" && offers.data.length === 0;
  const pages = nav.header.filter((l) => !(noOffers && l.target === "offers"));

  return (
    <footer data-site-footer className="relative overflow-hidden text-ivory">
      <div aria-hidden="true" className="v2-glow-footer absolute inset-0" />
      <div className="relative mx-auto max-w-[1280px] px-5 pt-8 pb-7 lg:px-10 lg:pt-10 lg:pb-10">
        {/* Desktop: one line. */}
        <div className="hidden items-center gap-9 border-t border-[rgb(236_226_208/0.12)] pt-7 text-sm text-ivory-muted lg:flex">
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
        <div className="grid grid-cols-2 gap-3 border-t border-[rgb(237_230_214/0.1)] pt-6 text-[15px] lg:hidden">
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
        {/* Designer credit (owner request, 2026-12-21): opens a WhatsApp chat with the designer. */}
        <p className="mt-6 border-t border-[rgb(237_230_214/0.06)] pt-4 text-center text-xs text-ivory-muted lg:mt-8">
          تصميم وتطوير{" "}
          <a href="https://wa.me/972592941591" target="_blank" rel="noopener noreferrer" className="font-medium text-gold no-underline underline-offset-4 hover:underline">
            م. عايد ربايعة
          </a>
        </p>
      </div>
    </footer>
  );
}
