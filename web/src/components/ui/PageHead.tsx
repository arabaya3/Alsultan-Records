import Link from "next/link";
import type { ReactNode } from "react";
import { photoUrl } from "@/features/public-content/gallery-model";
import { getBusinessSettings } from "@/features/public-content/queries";
import { PageHeroBackdrop } from "./PageHeroBackdrop";

/**
 * Dark page head of the «الكادر» redesign (Prototype: Work / Packages / Offers / About / Contact heads): optional back
 * link and gold label, the page H1 in Amiri (80 desktop · 52 tablet · 38 phone), a muted lead, then children
 * (tabs, status lines). Padding 170px from the top on desktop (the fixed header overlays the first 72px).
 * «خلفية الصفحات» (admin «الواجهة», migration 0044): only when the owner chose a photo is it shown faintly behind the
 * head under a night gradient; otherwise the head is plain night, as in the design.
 */
export async function PageHead({
  title,
  label,
  lead,
  back,
  children,
  detail = false,
  titleAs = "h1",
  backdrop = true,
}: {
  title: ReactNode;
  label?: ReactNode;
  lead?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
  /** Detail pages (album, offer): 150px top padding and an H1 that can wrap long names. */
  detail?: boolean;
  titleAs?: "h1" | "p";
  /** false on pages that must never show another event's photo (albums). */
  backdrop?: boolean;
}) {
  const s = backdrop ? await getBusinessSettings() : null;
  const bg = s?.status === "ok" ? (s.data?.page_hero_photo_id ?? null) : null;
  const H = titleAs;
  return (
    <section data-page-head className="relative isolate overflow-hidden">
      {bg ? (
        <>
          <PageHeroBackdrop src={photoUrl(bg, "display")} />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,#0a0e1a_0%,rgb(10_14_26/0.86)_50%,rgb(10_14_26/0.6)_100%)]" />
        </>
      ) : null}
      <div className={`mx-auto max-w-[1280px] px-5 pt-10 pb-8 lg:px-10 ${detail ? "lg:pt-[78px]" : "lg:pt-[98px]"} lg:pb-[72px]`}>
        {back ? (
          <Link href={back.href} className="text-sm text-ivory-muted no-underline hover:text-gold">
            → {back.label}
          </Link>
        ) : null}
        {label ? (
          <div data-reveal="up" className={`text-sm text-gold lg:text-[15px] ${back ? "mt-5" : ""}`}>
            {label}
          </div>
        ) : null}
        <H
          data-reveal="up"
          data-delay="80"
          className={`m-0 font-amiri leading-[1.2] font-bold ${label || back ? "mt-2" : ""} ${
            detail ? "text-[34px] leading-[1.3] md:text-[52px] lg:text-[80px] lg:leading-[1.2]" : "text-[38px] md:text-[52px] lg:text-[80px]"
          }`}
        >
          {title}
        </H>
        {lead ? (
          <p data-reveal="up" data-delay="80" className="mt-1 mb-0 max-w-[720px] text-ivory-muted lg:mt-2 lg:text-xl">
            {lead}
          </p>
        ) : null}
        {children}
      </div>
    </section>
  );
}
