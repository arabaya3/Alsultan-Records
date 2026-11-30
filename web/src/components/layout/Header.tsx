import Link from "next/link";
import { activeLogoSrc, Logo } from "@/components/brand/Logo";
import { bookingHref } from "@/features/public-content/contact";
import { getBusinessSettings } from "@/features/public-content/queries";
import { getActiveOffers, getSiteNav } from "@/features/public-content/cms-queries";
import { offerPath } from "@/lib/site-targets";
import { stripEmoji } from "@/lib/strip-emoji";
import { HeaderNav } from "./HeaderNav";
import { HeaderShell } from "./HeaderShell";
import { MobileMenu } from "./MobileMenu";

/**
 * Redesign v2 header (fixed, 72px; 64px on phones): logo · CMS nav (active item gold) · spacer · «تسجيل الدخول» ·
 * outlined gold «تواصل عبر واتساب». Transparent at the top; HeaderShell fades in the night background after 60px and
 * hides the WhatsApp button on the home page until then. The «العروض» link shows only while an offer is active.
 */
export async function Header() {
  const [settings, nav, offers] = await Promise.all([getBusinessSettings(), getSiteNav(), getActiveOffers()]);
  const s = settings.status === "ok" ? settings.data : null;
  const book = bookingHref(s);
  const noOffers = offers.status === "ok" && offers.data.length === 0;
  const links = nav.header.filter((l) => !(noOffers && l.target === "offers")).map((l) => ({ href: l.href, label: l.label }));
  const first = offers.status === "ok" ? offers.data[0] : undefined;
  const offer = first ? { href: offerPath(first.slug), title: stripEmoji(first.title) } : null;
  const logo = activeLogoSrc(s?.active_logo_id);
  return (
    <HeaderShell>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-gold focus:px-4 focus:py-2 focus:text-night"
      >
        تخطَّ إلى المحتوى
      </a>
      <div className="relative mx-auto flex h-full w-full max-w-[1280px] items-center gap-10 px-5 lg:px-10">
        {/* Logo links home itself. */}
        <Logo height={48} priority className="!h-10 lg:!h-12" src={logo} />
        <HeaderNav links={links} />
        <div className="flex-1" />
        <div className="hidden items-center gap-10 lg:flex">
          <Link href="/login" data-login-link className="text-sm text-ivory-muted no-underline hover:text-gold">
            تسجيل الدخول
          </Link>
          {book ? (
            <a
              href={book}
              target="_blank"
              rel="noopener noreferrer"
              data-whatsapp-cta=""
              className="v2-header__cta flex h-10 items-center rounded-[2px] border border-[rgb(200_164_92/0.6)] px-[18px] text-[15px] font-medium text-gold no-underline hover:bg-gold hover:text-night"
            >
              تواصل عبر واتساب
            </a>
          ) : null}
        </div>
        <div className="lg:hidden">
          <MobileMenu bookHref={book} links={links} logo={logo} offer={offer} />
        </div>
      </div>
    </HeaderShell>
  );
}
