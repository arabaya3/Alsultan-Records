import Link from "next/link";
import type { ReactNode } from "react";
import { YtThumb } from "@/components/media/youtube/YtThumb";
import { HeroDrift } from "./HeroDrift";

/**
 * Home page of the «الكادر» redesign (design_handoff_sultan_v2, Prototype isHome + Mobile v2 home). Layout and copy
 * follow the handoff exactly; every name, count, cover, offer and package comes from the site's data (page.tsx).
 */

export type HomeFrame = { href: string; src: string; caption: string };
export type HomeVideo = { id: string; href: string; title: string; cats: string; dur: string | null };
export type HomeAlbum = { slug: string; href: string; src: string; thumb: string; title: string; count: string };
export type HomeOffer = { href: string; name: string; pkg: string | null; items: string[]; more: number; period: string | null; dates: string | null };
export type HomePkgTile = { href: string; label: string; n: number };
export type HomeStat = { key: string; value: string; label: string };

const Arrow = () => <> ←</>;

function Play({ size, color }: { size: number; color: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: 0, height: 0, borderStyle: "solid", borderWidth: `${size}px 0 ${size}px ${Math.round(size * 1.6)}px`, borderColor: `transparent transparent transparent ${color}` }}
    />
  );
}

/* ------------------------------------------------------------------ hero */
export function HomeHero({
  label,
  title,
  frames,
  whatsappHref,
  ctaLabel,
}: {
  label: string;
  title: ReactNode;
  frames: HomeFrame[];
  whatsappHref: string | null;
  ctaLabel: string;
}) {
  const [big, left, right] = frames;
  const cta = whatsappHref ? (
    <a href={whatsappHref} target="_blank" rel="noopener noreferrer" data-whatsapp-cta="" className="v2-btn w-full lg:w-auto">
      {ctaLabel}
    </a>
  ) : null;
  // «احجز مناسبتك» (owner request 2026-12-30): the booking form on /book (type, date, place, hours, cameras → WhatsApp).
  const book = (
    <Link href="/book" data-home-book className="flex min-h-[52px] items-center justify-center rounded-[2px] border border-gold px-6 font-medium text-gold no-underline hover:bg-gold/10">
      احجز مناسبتك
    </Link>
  );
  return (
    <section data-home-hero aria-labelledby="hero-title" className="relative overflow-hidden lg:min-h-[860px] lg:pb-[110px]">
      <div aria-hidden="true" className="v2-hero-glow absolute inset-0" />
      <HeroDrift />
      <div className="relative mx-auto max-w-[1280px] px-5 pt-10 pb-12 lg:grid lg:grid-cols-[1fr_540px] lg:items-start xl:grid-cols-[1fr_minmax(0,660px)] lg:gap-10 lg:px-10 lg:pt-[78px] lg:pb-0">
        <div className="lg:pt-[70px]">
          <p data-reveal="up" className="m-0 text-sm text-gold lg:text-[15px]">
            {label}
          </p>
          <h1 id="hero-title" data-reveal="up" data-delay="120" className="mt-3 mb-0 font-amiri text-[48px] [text-wrap:wrap] leading-[1.25] font-bold lg:mt-6 lg:text-[56px] xl:text-[96px] lg:leading-[1.22]">
            {title}
          </h1>
          <div data-reveal="up" data-delay="260" className="mt-11 hidden flex-wrap items-center gap-x-8 gap-y-4 whitespace-nowrap lg:flex">
            <Link href="/work" className="flex items-center gap-3.5 text-lg font-medium text-ivory no-underline hover:text-gold">
              <span className="flex size-14 items-center justify-center rounded-full border border-[rgb(236_226_208/0.5)]">
                <span className="ml-[3px] flex">
                  <Play size={8} color="currentColor" />
                </span>
              </span>
              شاهد الأعمال
            </Link>
            {cta}
            {book}
          </div>
        </div>

        {/* Desktop: three 2:3 frames (the covers of the three most recent albums). */}
        {frames.length ? (
          <div data-hero-frames className="relative hidden h-[640px] origin-top-left scale-[.82] lg:block xl:scale-100" dir="ltr">
            {left ? (
              <div data-drift="-0.05" className="absolute top-[190px] left-0 w-[190px]">
                <Link href={left.href} data-reveal="wipe" data-delay="300" className="v2-zoom block aspect-[2/3] overflow-hidden bg-night-2" aria-label={left.caption}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img data-kb="1" src={left.src} alt="" decoding="async" className="size-full object-cover" />
                </Link>
                <p dir="rtl" className="mt-2.5 mb-0 text-[13px] text-ivory-muted">{left.caption}</p>
              </div>
            ) : null}
            {big ? (
              <div data-drift="-0.11" data-home-hero-photo className="absolute top-[30px] left-[214px] w-[290px]">
                <div aria-hidden="true" className="v2-marks -inset-x-3 -top-3 h-[459px]" />
                <Link href={big.href} data-reveal="wipe" className="v2-zoom relative block aspect-[2/3] overflow-hidden bg-night-2" aria-label={big.caption}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img data-kb="1" data-hero-photo="sharp" src={big.src} alt="" decoding="async" fetchPriority="high" className="size-full object-cover" />
                </Link>
                <p dir="rtl" className="mt-[22px] mb-0 text-[13px] text-ivory-muted">{big.caption}</p>
              </div>
            ) : null}
            {right ? (
              <div data-drift="-0.02" className="absolute top-[300px] left-[528px] w-[132px]">
                <Link href={right.href} data-reveal="wipe" data-delay="520" className="v2-zoom block aspect-[2/3] overflow-hidden bg-night-2" aria-label={right.caption}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img data-kb="1" src={right.src} alt="" decoding="async" className="size-full object-cover" />
                </Link>
                <p dir="rtl" className="mt-2.5 mb-0 text-[13px] text-ivory-muted">{right.caption}</p>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Phones: two frames (224px with corner marks + 108px), then the two buttons. */}
        {frames.length ? (
          <div data-hero-frames-phone className="relative mt-9 h-[380px] lg:hidden">
            {big ? (
              <div className="absolute top-0 right-0 w-[224px]">
                <div aria-hidden="true" className="v2-marks -inset-2.5" />
                <Link href={big.href} className="relative block" aria-label={big.caption}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={big.src} alt="" decoding="async" fetchPriority="high" className="block aspect-[2/3] w-full object-cover" />
                </Link>
              </div>
            ) : null}
            {left ? (
              <div className="absolute top-[150px] left-0 w-[108px]">
                <Link href={left.href} className="block" aria-label={left.caption}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={left.src} alt="" loading="lazy" decoding="async" className="block aspect-[2/3] w-full object-cover" />
                </Link>
                <p className="mt-2 mb-0 text-xs text-ivory-muted">{left.caption}</p>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="mt-9 flex flex-col gap-3.5 lg:hidden">
          {cta}
          {book}
          <Link href="/work" className="flex h-[52px] items-center justify-center gap-2.5 rounded-[2px] border border-[rgb(236_226_208/0.4)] font-medium text-ivory no-underline">
            <span className="flex">
              <Play size={6} color="#ECE2D0" />
            </span>
            شاهد الأعمال
          </Link>
        </div>
      </div>
      <div aria-hidden="true" className="absolute inset-x-0 bottom-8 hidden items-center justify-center gap-3 text-[13px] text-ivory-muted lg:flex">
        <span className="h-9 w-px bg-[linear-gradient(to_bottom,rgb(236_226_208/0),#c8a45c)]" />
        مرّر لتكمل الحكاية
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ من نحن */
const CREW = ["طاقم نسائي مختص بالتصوير لحفلات النساء", "طاقم شباب مختص"];
const SERVICES = [
  { title: "تصوير فوتوغرافي", body: "توثيق أجمل لحظات مناسبتكم بصور تُعبّر عن تفاصيلها." },
  { title: "تصوير فيديو", body: "تغطية مرئية متكاملة للمناسبة بجودة احترافية." },
];

export function AboutImage({ ratio = "4/5", position = "35% center", sticky = false }: { ratio?: string; position?: string; sticky?: boolean }) {
  return (
    <div className={`relative ${sticky ? "lg:sticky lg:top-[104px]" : ""}`}>
      <div aria-hidden="true" className="v2-marks -inset-3.5 hidden lg:block" />
      <div data-reveal="wipe" className="relative overflow-hidden rounded-[2px] bg-[#e2d8c4] lg:rounded-none" style={{ aspectRatio: ratio }}>
        {/* Illustrative image (owner-approved, alt="", no caption, no names). */}
        {/* Slow, looping camera drift (zoom and pan) so the still plays like a short clip; off under reduced motion. */}
        <div className="about-drift size-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          data-kb="1"
          src="/brand/about-studio-1200.webp"
          srcSet="/brand/about-studio-600.webp 600w, /brand/about-studio-1200.webp 1200w"
          sizes="(max-width: 1023px) 100vw, 480px"
          alt=""
          loading="lazy"
          decoding="async"
          className="block size-full object-cover"
          style={{ objectPosition: position }}
        />
        </div>
        {/* Plays like a short clip: a camera flash now and then (the photographer is shooting), a soft shade at the
            foot and the studio logo fading in over it. Decorative only; off under reduced motion. */}
        <div aria-hidden="true" className="about-flash pointer-events-none absolute inset-0 bg-white" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[rgb(10_14_26/0.75)] to-transparent" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img aria-hidden="true" src="/brand/logo-main.webp" alt="" loading="lazy" decoding="async" className="about-logo pointer-events-none absolute inset-0 m-auto w-[85%] drop-shadow-[0_2px_8px_rgb(0_0_0/0.6)]" />
      </div>
    </div>
  );
}

export function Stats({ stats, size, hook = false }: { stats: HomeStat[]; size: "sm" | "lg"; hook?: boolean }) {
  return (
    <>
      {stats.map((s) => (
        <div key={s.label} {...(hook ? { "data-hero-stat": s.key } : {})}>
          <div dir="ltr" {...(hook ? { "data-hero-stat-value": "" } : {})} className={`text-right font-amiri leading-none font-bold ${size === "lg" ? "text-[44px]" : "text-[34px]"}`}>
            {s.value}
          </div>
          <div className={`text-sm text-stone-muted ${size === "lg" ? "mt-1.5" : "mt-1"}`}>{s.label}</div>
        </div>
      ))}
    </>
  );
}

export function HomeAbout({ stats }: { stats: HomeStat[] }) {
  return (
    <section data-home-section="about" aria-labelledby="about-title" className="bg-stone text-deep-ink">
      <div className="mx-auto max-w-[1280px] px-5 py-14 lg:grid lg:grid-cols-[5fr_6fr] lg:items-center lg:gap-[110px] lg:px-10 lg:py-[140px]">
        <div className="hidden lg:block">
          <AboutImage />
        </div>
        <div>
          <p data-reveal="up" className="m-0 text-sm text-gold-deep lg:text-[15px]">من نحن</p>
          <h2 id="about-title" data-reveal="up" data-delay="80" className="mt-2 mb-0 font-amiri text-[30px] leading-[1.3] font-bold lg:mt-3.5 lg:text-[60px] lg:leading-[1.25]">
            نحفظ الحكاية،<br className="hidden lg:inline" /> لا المشهد فقط.
          </h2>
          <p data-reveal="up" data-delay="160" className="mt-2.5 mb-0 text-stone-muted lg:mt-5 lg:text-xl">
            ستوديو فلسطيني متخصص بتوثيق المناسبات صوتًا وصورة.
          </p>
          <div className="mt-6 lg:hidden">
            <AboutImage />
          </div>
          {/* Phones: the two services. */}
          <div className="mt-6 flex flex-col gap-4 lg:hidden">
            {SERVICES.map((s) => (
              <div key={s.title} className="border-t border-[rgb(20_26_40/0.18)] pt-4">
                <h3 className="m-0 font-amiri text-[21px] font-bold">{s.title}</h3>
                <p className="mt-1 mb-0 text-[15px] text-stone-muted">{s.body}</p>
              </div>
            ))}
          </div>
          <div data-reveal="up" data-delay="250" className="mt-8 hidden flex-col gap-2.5 text-lg font-medium lg:flex">
            {CREW.map((c) => (
              <div key={c} className="flex items-center gap-3">
                <span aria-hidden="true" className="size-2 rotate-45 bg-gold-deep" />
                {c}
              </div>
            ))}
          </div>
          {stats.length ? (
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[rgb(20_26_40/0.18)] pt-5 lg:hidden">
              <Stats stats={stats} size="sm" />
            </div>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2 lg:hidden">
            {CREW.map((c) => (
              <span key={c} className="flex h-9 items-center rounded-full border border-[rgb(20_26_40/0.2)] px-3.5 text-sm">
                {c}
              </span>
            ))}
          </div>
          <div data-reveal="up" data-delay="280" className="mt-10 hidden items-end gap-14 border-t border-[rgb(22_27_41/0.18)] pt-7 lg:flex">
            {stats.length ? (
              <div data-hero-stats className="contents">
                <Stats stats={stats} size="lg" hook />
              </div>
            ) : null}
            <div className="flex-1" />
            <Link href="/about" className="inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-[2px] border border-[rgb(122_92_30/0.6)] px-5 font-medium text-gold-deep no-underline transition-colors hover:bg-gold-deep hover:text-stone">
              تعرّف على الاستوديو<Arrow />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ الأعمال */
function VideoTag({ dur }: { dur: string | null }) {
  if (!dur) return null;
  return (
    <span className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-2 bg-[rgb(10_14_26/0.8)] px-2.5 py-1 text-[13px] text-ivory">
      <span className="flex">
        <Play size={5} color="#C8A45C" />
      </span>
      {dur}
    </span>
  );
}

export function HomeWorks({ videos, albums }: { videos: HomeVideo[]; albums: HomeAlbum[] }) {
  if (!videos.length && !albums.length) return null;
  const big = videos.length > 2;
  return (
    <section data-home-section="works" aria-labelledby="work-title" className="relative overflow-hidden">
      <div aria-hidden="true" className="v2-works-glow absolute inset-x-0 top-0 h-[700px]" />
      <div className="relative mx-auto max-w-[1280px] py-14 lg:px-10 lg:py-[140px]">
        {/* Section head: «أعمالنا» on phones; on desktop the albums and videos headings lead (owner, 2026-12-19). */}
        <div className="flex items-baseline justify-between px-5 lg:block lg:px-0">
          <h2 id="work-title" className="m-0 font-amiri text-[28px] font-bold lg:sr-only">أعمالنا</h2>
          <Link href="/work" className="text-[15px] text-gold no-underline lg:hidden">
            كل الأعمال<Arrow />
          </Link>
        </div>

        {albums.length ? (
          <div data-home-section="albums">
            <div className="mt-8 flex items-baseline justify-between px-5 lg:mt-0 lg:px-0">
              <h3 id="albums-title" data-reveal="up" className="m-0 font-amiri text-2xl font-bold lg:text-[40px]">ألبومات الصور</h3>
              <Link href="/work?tab=photos" data-home-all-albums className="text-[15px] font-medium text-gold no-underline underline-offset-8 hover:underline lg:text-[17px]">
                كل الألبومات<Arrow />
              </Link>
            </div>
            {/* «ابحث عن مناسبتك» (owner request 2026-12-30): a plain GET form, works without JavaScript; the albums page filters by ?q. */}
            <form role="search" action="/work" method="get" data-home-search className="mt-6 flex gap-2 px-5 lg:px-0">
              <input type="hidden" name="tab" value="photos" />
              <label htmlFor="home-search" className="sr-only">ابحث عن مناسبتك</label>
              <input id="home-search" name="q" type="search" maxLength={80} placeholder="ابحث عن مناسبتك: اسم العريس أو البلدة" className="min-h-12 min-w-0 flex-1 rounded-sm border border-hairline bg-surface px-4 text-base text-ivory placeholder:text-ivory-muted focus:border-gold focus:outline-none" />
              <button type="submit" className="min-h-12 shrink-0 rounded-sm bg-gold px-5 font-semibold text-night-deep hover:opacity-90">بحث</button>
            </form>
            {/* «شاهد كل صورك» (owner 2026-12-31): a selfie finds the visitor's photos in every published album. */}
            <p className="m-0 mt-3 px-5 text-[15px] text-ivory-muted lg:px-0">
              بتدوّر على صورك؟{" "}
              <Link href="/my-photos" data-home-my-photos className="font-medium text-gold underline-offset-8 hover:underline">
                شاهد كل صورك بسيلفي واحد<Arrow />
              </Link>
            </p>
            <ul className="mt-10 hidden list-none items-start gap-6 p-0 lg:grid lg:grid-cols-4">
              {albums.map((a, i) => (
                <li key={a.href}>
                  <Link href={a.href} data-album-card={a.slug} className="v2-zoom flex flex-col gap-3 text-ivory no-underline">
                    <span data-reveal="wipe" data-delay={String(i * 120)} className="block aspect-[2/3] overflow-hidden bg-night-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                    </span>
                    <span>
                      <span className="block text-base leading-normal font-medium">{a.title}</span>
                      <span className="block text-sm text-ivory-muted">{a.count}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <ul className="mt-4 grid list-none grid-cols-2 gap-x-3.5 gap-y-5 p-0 px-5 lg:hidden">
              {albums.map((a) => (
                <li key={a.href}>
                  <Link href={a.href} className="flex flex-col gap-2 text-ivory no-underline">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.thumb} alt="" loading="lazy" decoding="async" className="block aspect-[4/5] w-full rounded-[2px] bg-[#18223a] object-cover" />
                    <span className="text-sm leading-normal">{a.title}</span>
                    <span className="text-[13px] text-[#a9afbd]">{a.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {videos.length ? (
          <div data-home-section="videos">
            <div className="mt-10 flex items-baseline justify-between px-5 lg:mt-[110px] lg:px-0">
              <h3 id="videos-title" data-reveal="up" className="m-0 font-amiri text-2xl font-bold lg:text-[40px]">الفيديوهات</h3>
              <Link href="/work?tab=videos" data-home-all-videos className="text-[15px] font-medium text-gold no-underline underline-offset-8 hover:underline lg:text-[17px]">
                كل الفيديوهات<Arrow />
              </Link>
            </div>
            <ul className="mt-10 hidden list-none grid-cols-3 items-start gap-x-6 gap-y-12 p-0 lg:grid">
              {videos.map((v, i) => {
                const large = big && i === 0;
                return (
                  <li key={v.id} className={large ? "col-span-2 row-span-2 self-stretch" : ""}>
                    <Link href={v.href} data-home-work={v.id} data-reveal="up" className={`v2-zoom flex flex-col gap-3.5 text-ivory no-underline ${large ? "h-full" : ""}`}>
                      <span className={`relative block overflow-hidden bg-night-2 ${large ? "min-h-0 flex-1" : "aspect-video"}`}>
                        {large ? (
                          <>
                            {/* The box is taller than 16:9 so both columns end level: the still is shown whole (contain)
                                over a blurred copy of itself, never cropped. */}
                            <YtThumb id={v.id} quality="mqdefault" className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl" />
                            <YtThumb id={v.id} quality="maxresdefault" className="relative size-full object-contain" />
                          </>
                        ) : (
                          <YtThumb id={v.id} quality="mqdefault" className="size-full object-cover" />
                        )}
                        <VideoTag dur={v.dur} />
                      </span>
                      <span>
                        <span className={`block leading-normal font-medium ${large ? "text-2xl" : "text-[17px]"}`}>{v.title}</span>
                        {v.cats ? <span className="mt-1 block text-sm text-ivory-muted">{v.cats}</span> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <ul className="v2-noscroll mt-5 flex list-none snap-x gap-3.5 overflow-x-auto p-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-5 lg:hidden max-sm:[&>li:first-child]:ms-5 max-sm:[&>li:last-child]:me-5">
              {videos.map((v) => (
                <li key={v.id} className="w-[290px] flex-none snap-start sm:w-auto">
                  <Link href={v.href} className="flex flex-col gap-2.5 text-ivory no-underline">
                    <span className="relative block aspect-video overflow-hidden rounded-[2px] bg-[#18223a]">
                      <YtThumb id={v.id} quality="mqdefault" className="size-full object-cover" />
                      {v.dur ? <span className="absolute bottom-2 left-2 rounded px-2 text-xs bg-[rgb(9_13_24/0.82)]">{v.dur}</span> : null}
                    </span>
                    <span className="text-[15px] leading-normal font-medium">{v.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ العرض والبكجات */
export function HomeOfferPackages({ offer, tiles }: { offer: HomeOffer | null; tiles: HomePkgTile[] }) {
  if (!offer && !tiles.length) return null;
  return (
    <section data-home-section="offers" aria-labelledby={offer ? "offers-title" : "packages-title"} className="bg-stone text-deep-ink">
      <div className="mx-auto max-w-[1280px] px-5 py-14 lg:px-10 lg:py-[140px]">
        {offer ? (
          <>
            {/* Desktop: status line + one featured offer row. */}
            <div className="hidden lg:block">
              <p id="offers-title" data-reveal="up" className="m-0 flex items-center gap-2.5 text-[15px] text-gold-deep">
                <span aria-hidden="true" className="size-2 rounded-full bg-henna" />
                عرض جارٍ الآن · لفترة محدودة
              </p>
              <Link
                href={offer.href}
                data-reveal="up"
                data-delay="80"
                data-home-offer
                className="v2-row group mt-5 grid grid-cols-[5fr_4fr_3fr] gap-12 border-t border-b border-t-deep-ink border-b-[rgb(22_27_41/0.18)] py-10 text-deep-ink no-underline hover:text-deep-ink"
              >
                <div>
                  <div className="font-amiri text-[56px] leading-[1.25] font-bold">{offer.name}</div>
                  {offer.pkg ? <div className="mt-1.5 text-[15px] text-stone-muted">على بكج: {offer.pkg}</div> : null}
                </div>
                <div className="flex flex-col gap-1.5 text-base">
                  {offer.items.map((it) => (
                    <span key={it}>{it}</span>
                  ))}
                  {offer.more ? <span className="text-sm text-stone-muted">+ {offer.more} بنود أخرى في التفاصيل</span> : null}
                </div>
                <div className="flex flex-col gap-3.5">
                  {offer.period ? (
                    <div>
                      <div className="text-[13px] text-stone-muted">الفترة</div>
                      {offer.period}
                    </div>
                  ) : null}
                  {offer.dates ? (
                    <div>
                      <div className="text-[13px] text-stone-muted">مدة العرض</div>
                      {offer.dates}
                    </div>
                  ) : null}
                  <div className="flex-1" />
                  <div className="inline-flex h-11 shrink-0 items-center self-start whitespace-nowrap rounded-[2px] border border-[rgb(122_92_30/0.6)] px-5 font-medium text-gold-deep transition-colors group-hover:bg-gold-deep group-hover:text-stone">
                    عرض التفاصيل<Arrow />
                  </div>
                </div>
              </Link>
            </div>
            {/* Phones: «عروض التصوير» card. */}
            <div className="lg:hidden">
              <p className="m-0 text-sm text-gold-deep">عروض التصوير</p>
              <Link href={offer.href} className="mt-3.5 block rounded-[2px] bg-[#111727] p-6 text-ivory no-underline">
                <span className="block text-[13px] text-gold">لفترة محدودة</span>
                <span className="mt-1.5 block font-amiri text-[26px] font-bold">{offer.name}</span>
                {offer.period ? <span className="block text-sm text-[#a9afbd]">{offer.period}</span> : null}
                <span className="mt-4 inline-flex h-11 items-center whitespace-nowrap rounded-[2px] border border-[rgb(200_164_92/0.6)] px-5 text-[15px] font-medium text-gold">
                  عرض التفاصيل<Arrow />
                </span>
              </Link>
            </div>
          </>
        ) : null}
        <Link
          href="/packages"
          className={`flex h-[52px] items-center justify-center rounded-[2px] border border-deep-ink font-medium text-deep-ink no-underline lg:hidden ${offer ? "mt-3.5" : ""}`}
        >
          شاهد البكجات
        </Link>

        {tiles.length ? (
          <div className={`hidden grid-cols-[4fr_8fr] gap-12 lg:grid ${offer ? "mt-[72px]" : ""}`}>
            <div>
              <h3 id="packages-title" data-reveal="up" className="m-0 font-amiri text-[40px] font-bold">البكجات</h3>
            </div>
            <ul className="m-0 grid list-none grid-cols-4 gap-6 p-0">
              {tiles.map((c, i) => (
                <li key={c.href}>
                  <Link
                    href={c.href}
                    data-reveal="up"
                    data-delay={String(i * 80)}
                    className="block border-t border-[rgb(22_27_41/0.3)] pt-[18px] text-deep-ink no-underline transition-colors hover:border-gold-deep hover:text-deep-ink"
                  >
                    <span className="block font-amiri text-[28px] font-bold">{c.label}</span>
                    <span className="block text-sm text-stone-muted">{c.n}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {/* «كل البكجات» closes the row as a button, in the same column as the offer's «عرض التفاصيل» above (owner, 2026-12-19). */}
            <div className="col-span-2 grid grid-cols-[5fr_4fr_3fr] gap-12">
              <Link href="/packages" className="col-start-3 inline-flex h-11 items-center self-start justify-self-start whitespace-nowrap rounded-[2px] border border-[rgb(122_92_30/0.6)] px-5 font-medium text-gold-deep no-underline transition-colors hover:bg-gold-deep hover:text-stone">
                كل البكجات<Arrow />
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
