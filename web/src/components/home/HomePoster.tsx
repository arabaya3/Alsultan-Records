import Link from "next/link";
import { photoCountLabel } from "@/components/media/gallery/AlbumCard";
import { photoUrl, type PhotoAlbum } from "@/features/public-content/gallery-model";
import { bidiDir } from "@/lib/bidi";
import { ButtonLink } from "@/components/ui/Button";
import { PhoneIcon } from "@/components/ui/SocialIcons";
import { WhatsAppLink } from "@/components/ui/WhatsAppCta";
import { HOME_POSTER } from "@/features/public-content/home-content";
import { SITE_NAME_AR } from "@/features/public-content/site";

/**
 * Homepage sections of the owner's poster design: navy hero with a diagonal photo edge,
 * ivory «من نحن» / «كيف نوثّق مناسبتكم» / «من أعمالنا», navy contact bar. Server components only, no motion beyond
 * hover colour changes. Titles, intros, photos and works are passed in by the page (the owner's saved settings):
 * nothing here invents media.
 */

const column = "mx-auto w-full max-w-[70rem] px-[var(--gutter)]";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function CameraIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 40" width={56} height={47} {...stroke} strokeWidth={2.4}>
      <path d="M6 10h8l3-5h14l3 5h8a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3Z" />
      <circle cx="24" cy="22" r="7.5" />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 40" width={56} height={47} {...stroke} strokeWidth={2.4}>
      <rect x="3" y="7" width="29" height="26" rx="5" />
      <path d="M32 17l11-6.5a1 1 0 0 1 1.5.9v17.2a1 1 0 0 1-1.5.9L32 23Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={22} height={22} fill="currentColor">
      <path d="M12 2a7.5 7.5 0 0 0-7.5 7.5c0 5.2 6.3 11.6 6.9 12.2a.85.85 0 0 0 1.2 0c.6-.6 6.9-7 6.9-12.2A7.5 7.5 0 0 0 12 2Zm0 10.4a2.9 2.9 0 1 1 0-5.8 2.9 2.9 0 0 1 0 5.8Z" />
    </svg>
  );
}

/** Centred section title between two gold rules; `pill` sets it on a soft beige pill (ivory sections). */
export function PosterHeading({ id, title, wide = false, pill = false }: { id: string; title: string; wide?: boolean; pill?: boolean }) {
  const rule = `h-px min-w-6 flex-1 bg-gold-press ${wide ? "sm:max-w-56" : "sm:max-w-40"} ${pill ? "max-sm:min-w-3" : ""}`;
  return (
    <div className="flex items-center justify-center gap-4 sm:gap-8">
      <span aria-hidden="true" className={rule} />
      {/* The owner's title can be long: it wraps between the rules instead of pushing them off the screen. */}
      <h2
        id={id}
        className={`min-w-0 text-center font-bold tracking-tight break-words ${
          pill ? "rounded-full bg-cream-2 px-6 py-2 text-[clamp(1.25rem,1.05rem+1.2vw,2.125rem)] text-balance sm:px-10 sm:py-2.5" : "text-[clamp(1.625rem,1.3rem+1.6vw,2.5rem)]"
        }`}
      >
        {title}
      </h2>
      <span aria-hidden="true" className={rule} />
    </div>
  );
}

/** Soft card on the ivory bands (about, services). */
const card = "rounded-3xl bg-white/75 shadow-[0_14px_34px_-18px_rgb(60_45_20/0.35)] ring-1 ring-cream-line";

function PlayBadge() {
  return (
    <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
      <span className="grid size-16 place-items-center rounded-full bg-navy/70 text-ivory ring-2 ring-gold backdrop-blur-[2px] transition-transform duration-200 group-hover:scale-110 sm:size-[4.5rem]">
        <svg viewBox="0 0 24 24" width={26} height={26} fill="currentColor" className="translate-x-[2px]">
          <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
        </svg>
      </span>
    </span>
  );
}

/** The owner's optional section intro, under the heading. */
function Lead({ text }: { text: string | null }) {
  return text ? (
    <p data-section-intro className="mx-auto mt-4 max-w-3xl text-center text-lg break-words whitespace-pre-line text-tone-muted">
      {text}
    </p>
  ) : null;
}

function ContactCta({ href, label, className = "" }: { href: string | null; label: string; className?: string }) {
  // Same rule as every CTA on the site: WhatsApp when configured, else the contact page.
  return href ? (
    <WhatsAppLink href={href} size="lg" className={`home-pill ${className}`}>
      {label}
    </WhatsAppLink>
  ) : (
    <ButtonLink href="/contact" size="lg" className={`home-pill ${className}`}>
      تواصل معنا
    </ButtonLink>
  );
}

/** src = the sharp photo; placeholderSrc = its small variant, painted first while the sharp one is still on its way. */
export type HeroPhoto = { src: string; placeholderSrc: string };

/** «من نحن» inside the banner: the admin title, intro and the «شاهد أعمالنا» target. */
export type BannerAbout = { title: string; intro: string | null; workHref: string };

/**
 * Home banner (owner design 2026-11-29): the hero, the counters, «من نحن» and the offer strip are one cinematic navy
 * banner. The logo is in the header only. The photo column on the left (RTL: end side) runs the full height of the
 * banner and melts into the navy; on lg the studio's brand photo rises from its lower edge. The text column on the
 * right reads top to bottom: the place, the title (last line gold), the owner's line, the WhatsApp button, the two
 * counters, then «من نحن» (the owner's line, intro, both services, «شاهد أعمالنا»). The offer strip sits on the
 * banner's lower edge. Without `about` (hidden in the admin) the banner is the hero and the counters only.
 * title / sub / ctaLabel are the owner's saved texts (admin «الصفحة الرئيسية»); null = the poster's own text.
 * Fixed panel sizes, so nothing moves while the photos change.
 */
export function PosterHero({
  photo,
  whatsappHref,
  title,
  sub,
  ctaLabel,
  photoSlot,
  stats = [],
  about = null,
  brandPhoto = null,
  offerStrip = null,
}: {
  /** Counters, in reading order (photos, videos); only the ones the owner set. Empty → no row. */
  stats?: { value: string; label: string; key: string }[];
  photo: HeroPhoto | null;
  /** Replaces the single photo (the home slideshow); `photo` is then only its fallback. */
  photoSlot?: React.ReactNode;
  whatsappHref: string | null;
  title: string | null;
  sub: string | null;
  ctaLabel: string | null;
  about?: BannerAbout | null;
  /** The studio's own brand photo (static file), shown under the slideshow on lg when «من نحن» is in the banner. */
  brandPhoto?: HeroPhoto | null;
  /** The offer strip on the banner's lower edge (nothing when no offer is active). */
  offerStrip?: React.ReactNode;
}) {
  // A saved title written on two lines keeps the poster's look (last line gold); one line stays ivory.
  const lines = title ? title.split("\n").map((l) => l.trim()).filter(Boolean) : [...HOME_POSTER.titleLines];
  const merged = !!about;
  return (
    <section aria-labelledby="hero-title" data-home-hero data-banner={merged ? "merged" : "hero"} className={`relative isolate overflow-hidden bg-navy text-ivory ${merged ? "home-banner" : ""}`}>
      <div className="relative">
        <div
          data-home-hero-photo
          className={`home-hero-photo relative aspect-[4/3] overflow-hidden sm:aspect-[16/9] lg:absolute lg:inset-y-0 lg:end-0 lg:aspect-auto lg:w-[50%] ${merged ? "lg:w-[52%]" : ""}`}
        >
          <div data-banner-top={merged && brandPhoto ? "" : undefined} className={`absolute inset-0 ${merged && brandPhoto ? "banner-top-photo lg:bottom-[46%]" : ""}`}>
            {photoSlot ?? (photo ? (
              // Decorative studio photo (through /p): the small variant paints first, the sharp one covers it.
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.placeholderSrc} data-hero-photo="placeholder" alt="" aria-hidden="true" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover object-[50%_18%]" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.src} data-hero-photo="sharp" alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover object-[50%_18%]" />
              </>
            ) : (
              <div className="ink-texture absolute inset-0" />
            ))}
          </div>
          {merged && brandPhoto ? (
            <div data-about-photo className="banner-brand-photo absolute inset-x-0 bottom-0 z-[2] hidden h-[54%] lg:block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brandPhoto.src}
                srcSet={`${brandPhoto.placeholderSrc} 480w, ${brandPhoto.src} 1536w`}
                sizes="52vw"
                alt=""
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover object-[50%_35%]"
              />
            </div>
          ) : null}
        </div>
        <div className={`relative z-10 mx-auto flex w-full max-w-[var(--content-max)] px-[var(--gutter)] max-lg:-mt-6 lg:items-center ${merged ? "" : "lg:min-h-[clamp(28rem,34vw,32rem)]"}`}>
          <div data-hero-text className={`flex w-full min-w-0 flex-col items-start py-6 ${merged ? "lg:w-[46%] lg:pt-10 lg:pb-10" : "lg:w-[54%] lg:py-12"}`}>
            <p data-hero-place className="flex items-center gap-2 text-base text-ivory sm:text-lg">
              <span className="shrink-0 text-gold"><PinIcon /></span>
              <span>{HOME_POSTER.location}</span>
            </p>
            <span aria-hidden="true" className="mt-3 h-px w-28 bg-[linear-gradient(to_left,var(--color-gold),transparent)]" />
            <h1 id="hero-title" className="mt-5 max-w-full text-[clamp(2rem,1.3rem+3.4vw,4rem)] leading-[1.25] lg:text-[clamp(2.75rem,3.5vw,4rem)] font-bold tracking-tight break-words">
              <span data-hero-title={title ? "saved" : "default"} className="flex flex-col">
                {lines.map((l, i) => (
                  <span key={i} className={`block ${i === lines.length - 1 && lines.length > 1 ? "text-gold" : ""}`}>
                    {l}
                  </span>
                ))}
              </span>
            </h1>
            <svg aria-hidden="true" viewBox="0 0 280 16" className="mt-1 h-3 w-56 text-gold sm:w-72" fill="none">
              <path d="M2 12C70 4 170 1 278 5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            {sub ? (
              <p data-hero-sub="saved" className="mt-4 max-w-xl text-lg break-words whitespace-pre-line text-ivory/90 sm:text-xl">
                {sub}
              </p>
            ) : (
              <p data-hero-sub="default" className="mt-4 text-lg text-ivory/90 sm:text-xl">
                {SITE_NAME_AR}
              </p>
            )}
            <ContactCta href={whatsappHref} label={ctaLabel ?? HOME_POSTER.cta} className="mt-7 min-w-64 sm:min-w-80" />
            {merged && stats.length ? <BannerStats stats={stats} /> : null}
            {about ? <BannerAbout {...about} /> : null}
          </div>
        </div>
      </div>
      {!merged && stats.length ? (
        <ul data-hero-stats aria-label="أرقامنا" className="relative z-10 mx-auto flex w-full max-w-[var(--content-max)] items-center justify-center gap-4 px-[var(--gutter)] pt-2 pb-8 sm:gap-8 lg:pb-10">
          <li aria-hidden="true" className="hidden h-px flex-1 bg-[linear-gradient(to_left,var(--color-gold),transparent)] opacity-70 sm:block" />
          {stats.map((s, i) => (
            <li key={s.key} data-hero-stat={s.key} className="flex items-center gap-4 sm:gap-8">
              {i > 0 ? <span aria-hidden="true" className="h-14 w-px bg-gold/60" /> : null}
              <span className="flex min-w-[8.5rem] flex-col items-center text-center sm:min-w-[11rem]">
                <span data-hero-stat-value className="font-display text-[clamp(2rem,1.4rem+2.6vw,3.5rem)] leading-none font-bold tracking-tight text-gold" dir="ltr">
                  {s.value}
                </span>
                <span className="mt-2 text-base font-semibold text-ivory sm:text-xl">{s.label}</span>
              </span>
            </li>
          ))}
          <li aria-hidden="true" className="hidden h-px flex-1 bg-[linear-gradient(to_right,var(--color-gold),transparent)] opacity-70 sm:block" />
        </ul>
      ) : null}
      {offerStrip ? <div className="relative z-10 bg-[linear-gradient(to_bottom,transparent,rgb(9_13_24/0.55))] px-[var(--gutter)]">{offerStrip}</div> : null}
    </section>
  );
}

/** The two counters inside the banner text column (photos first), with a gold divider. */
function BannerStats({ stats }: { stats: { value: string; label: string; key: string }[] }) {
  return (
    <ul data-hero-stats aria-label="أرقامنا" className="mt-8 flex flex-wrap items-center gap-6 sm:gap-10">
      {stats.map((s, i) => (
        <li key={s.key} data-hero-stat={s.key} className="flex items-center gap-6 sm:gap-10">
          {i > 0 ? <span aria-hidden="true" className="h-14 w-px bg-gold/60" /> : null}
          <span className="flex min-w-[7.5rem] flex-col items-center text-center sm:min-w-[9rem]">
            <span data-hero-stat-value className="font-display text-[clamp(2rem,1.5rem+2vw,3rem)] leading-none font-bold tracking-tight text-gold" dir="ltr">
              {s.value}
            </span>
            <span className="mt-2 flex items-center gap-2 text-base font-semibold text-ivory sm:text-lg">
              <span className="text-gold [&_svg]:h-5 [&_svg]:w-6">{s.key === "photos" ? <CameraIcon /> : <VideoIcon />}</span>
              {s.label}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** «من نحن» moved below other sections in the admin: the same content as its own navy band in that place. */
export function PosterAboutBand({ about }: { about: BannerAbout }) {
  return (
    <div data-tone="navy" className="tone-dark bg-navy pb-10 text-ivory sm:pb-12">
      <div className="mx-auto w-full max-w-[var(--content-max)] px-[var(--gutter)] [&>section]:mt-0">
        <BannerAbout {...about} />
      </div>
    </div>
  );
}

/** «من نحن» inside the banner: the owner's line, the intro, both services and «شاهد أعمالنا». */
function BannerAbout({ title, intro, workHref }: BannerAbout) {
  return (
    <section aria-labelledby="about-title" data-home-section="about" data-tone="navy" className="mt-8 w-full border-t border-gold/40 pt-7">
      {/* The admin title stays visible (small gold label), so the setting keeps working. */}
      <p className="flex items-center gap-3 text-base font-semibold text-gold">
        <span id="about-title">{title}</span>
        <span aria-hidden="true" className="h-0.5 w-10 bg-gold" />
      </p>
      <h2 className="mt-2 text-[clamp(1.5rem,1.15rem+1.4vw,2.25rem)] leading-snug font-bold tracking-tight text-ivory">
        {HOME_POSTER.about.headline}
      </h2>
      <p data-section-intro className="mt-3 max-w-xl text-base break-words whitespace-pre-line text-ivory/85 sm:text-lg">
        {intro ?? HOME_POSTER.about.body}
      </p>
      <ul data-about-services className="mt-6 grid max-w-xl grid-cols-2">
        {HOME_POSTER.services.items.map((x, i) => (
          <li key={x.title} className={`min-w-0 ${i ? "border-s border-gold/40 ps-4 sm:ps-6" : "pe-4 sm:pe-6"}`}>
            <h3 className="flex items-center gap-2 text-lg font-bold text-ivory">
              <span aria-hidden="true" className="text-gold [&_svg]:h-5 [&_svg]:w-6">{i ? <VideoIcon /> : <CameraIcon />}</span>
              {x.title}
            </h3>
            <p className="mt-1 text-base text-ivory/80">{x.body}</p>
          </li>
        ))}
      </ul>
      <ul data-about-team aria-label="فريقنا" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-ivory/85">
        {HOME_POSTER.about.team.map((t, i) => (
          <li key={t} className="flex items-center gap-3">
            {i > 0 ? <span aria-hidden="true" className="size-1.5 rounded-full bg-gold" /> : null}
            {t}
          </li>
        ))}
      </ul>
      <Link
        href={workHref}
        data-about-work
        className="mt-6 inline-flex min-h-11 items-center border-b-2 border-gold px-1 text-lg font-semibold text-gold transition-colors hover:text-ivory focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        شاهد أعمالنا
      </Link>
    </section>
  );
}

const ivory = "tone-ivory bg-ivory-band text-on-cream";
const pad = "py-7 sm:py-8";

export function PosterServices({ title, intro }: { title: string; intro: string | null }) {
  const icons = [<CameraIcon key="photo" />, <VideoIcon key="video" />];
  return (
    <section aria-labelledby="services-title" data-home-section="services" data-tone="ivory" className={`${ivory} ${pad}`}>
      <div className={column}>
        <PosterHeading id="services-title" title={title} wide pill />
        <Lead text={intro} />
        <ul className="mx-auto mt-8 grid max-w-[57rem] gap-4 sm:grid-cols-2 sm:gap-6">
          {HOME_POSTER.services.items.map((x, i) => (
            <li key={x.title} className={`flex items-center gap-5 p-5 sm:p-6 ${card}`}>
              <span className={`grid size-[4.5rem] shrink-0 place-items-center rounded-[42%_58%_55%_45%/50%_45%_55%_50%] text-gold-press sm:size-20 ${i ? "bg-gold/15" : "bg-cream-2"}`}>
                {icons[i]}
              </span>
              <div className="min-w-0">
                <h3 className="text-[clamp(1.25rem,1.1rem+0.8vw,1.625rem)] font-bold">{x.title}</h3>
                <p className="mt-1.5 text-base text-on-cream-muted sm:text-lg">{x.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export type PosterWork = {
  key: string;
  href: string;
  /** The work's own title: the link's accessible name. */
  title: string;
  src: string;
  srcSet?: string;
  /** A video opens a player: the card shows a play badge so it does not read as a photo. */
  video?: boolean;
  /** Album photos are shown whole; a 16:9 video thumbnail fills its 16:9 frame. */
  fit: "contain" | "cover";
};

/** «من أعمالنا»: as many works as the owner's limit allows (the poster shows two). */
export function PosterWorks({ title, intro, works }: { title: string; intro: string | null; works: PosterWork[] }) {
  const grid = works.length === 1 ? "max-w-[28rem]" : works.length === 2 ? "max-w-[57rem] sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <section aria-labelledby="work-title" data-home-section="works" data-tone="ivory" className={`${ivory} ${pad} pb-12 sm:pb-14`}>
      <div className={column}>
        <PosterHeading id="work-title" title={title} pill />
        <Lead text={intro} />
        {works.length ? (
          <ul className={`mx-auto mt-8 grid gap-3 ${grid}`}>
            {works.map((w) => (
              <li key={w.key}>
                <Link
                  href={w.href}
                  data-home-work={w.key}
                  className="group relative block aspect-video overflow-hidden rounded-2xl bg-night-deep outline-offset-4 transition-shadow duration-200 hover:shadow-[0_0_0_3px_var(--color-gold-press)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={w.src}
                    srcSet={w.srcSet}
                    sizes={w.srcSet ? "(min-width: 640px) 456px, 100vw" : undefined}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className={`absolute inset-0 size-full ${w.fit === "contain" ? "object-contain" : "object-cover"}`}
                  />
                  {w.video ? <PlayBadge /> : null}
                  <span className="sr-only">{w.video ? `فيديو: ${w.title}` : w.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="mt-8 text-center text-on-cream-muted">
            {HOME_POSTER.works.empty}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * Contact bar. Its details come from business_settings and it has no visible heading in the design. `over` is the band
 * it follows: on ivory it keeps the design's rounded shoulders, after a navy band it is a plain bar.
 */
export function PosterContactBar({
  whatsappHref,
  phone,
  ctaLabel,
  over,
}: {
  whatsappHref: string | null;
  phone: { label: string; href: string } | null;
  ctaLabel: string | null;
  over: "ivory" | "navy";
}) {
  const cell = "inline-flex min-h-11 items-center gap-3 text-xl font-medium";
  return (
    <div className={over === "ivory" ? "bg-ivory-band" : "bg-navy"}>
      <section
        aria-labelledby="contact-title"
        data-home-section="contact"
        data-tone="navy"
        className={`relative bg-navy text-ivory ${over === "ivory" ? "home-contact-bar" : "border-t border-hairline-gold"}`}
      >
        <h2 id="contact-title" className="sr-only">
          {HOME_POSTER.contactTitle}
        </h2>
        <div className={`${column} flex flex-col items-center justify-center gap-x-8 gap-y-3 py-6 md:flex-row md:py-5`}>
          <p className={cell}>
            <span className="text-gold">
              <PinIcon />
            </span>
            {HOME_POSTER.location}
          </p>
          {phone ? (
            <>
              <span aria-hidden="true" className="h-11 w-0.5 bg-gold max-md:hidden" />
              <a href={phone.href} data-home-phone className={`${cell} transition-colors hover:text-gold`}>
                <PhoneIcon size={22} />
                <span className="sr-only">الهاتف: </span>
                <span dir="ltr" className="font-bold tracking-wide">
                  {phone.label}
                </span>
              </a>
            </>
          ) : null}
          <span aria-hidden="true" className="h-11 w-0.5 bg-gold max-md:hidden" />
          <ContactCta href={whatsappHref} label={ctaLabel ?? HOME_POSTER.cta} className="min-w-64 sm:min-w-80" />
        </div>
      </section>
    </div>
  );
}

/**
 * Navy band for the owner's other home sections (offers, albums, counter, promos, how we work): the poster's centred
 * heading, the site's own dark cards inside.
 */
export function PosterBand({
  id,
  name,
  title,
  intro,
  action,
  children,
  tone = "navy",
}: {
  id: string;
  name: string;
  title: string;
  intro: string | null;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** "ivory": the light band right under the merged banner (it opens from the banner's navy). */
  tone?: "navy" | "ivory";
}) {
  return (
    <section aria-labelledby={id} data-home-section={name} data-tone={tone} className={tone === "ivory" ? "tone-ivory home-after-banner pt-14 pb-12 text-on-cream sm:pt-16 sm:pb-14" : "tone-dark bg-navy py-10 text-ivory sm:py-12"}>
      <div className="mx-auto w-full max-w-[var(--content-max)] px-[var(--gutter)]">
        <PosterHeading id={id} title={title} />
        <Lead text={intro} />
        <div className="mt-8">{children}</div>
        {action ? <div className="mt-8 flex justify-center">{action}</div> : null}
      </div>
    </section>
  );
}

/**
 * Home album card (owner design 2026-11-29): the album's real cover (through /p) fills a portrait frame with a soft navy
 * shade at the bottom, the album's own title and its real photo count on it, a gold hairline frame. The album page
 * itself still shows every photo whole; this is only the cover tile.
 */
export function HomeAlbumCard({ album, sizes }: { album: PhotoAlbum; sizes: string }) {
  return (
    <Link
      href={`/work/albums/${album.slug}`}
      data-album-card={album.slug}
      className="group relative block aspect-[4/5] overflow-hidden rounded-2xl border border-gold/50 bg-night-deep transition-[border-color,box-shadow] duration-300 hover:border-gold hover:shadow-[0_12px_32px_-16px_rgb(233_185_73/0.55)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
    >
      {album.coverId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl(album.coverId, "display")}
          srcSet={`${photoUrl(album.coverId, "thumb")} 320w, ${photoUrl(album.coverId, "display")} 1066w`}
          sizes={sizes}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover object-[50%_25%]"
        />
      ) : null}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-[linear-gradient(to_top,rgb(9_13_24/0.92),transparent)]" />
      <span className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
        <span className="line-clamp-2 font-display text-base leading-snug font-bold break-words text-ivory sm:text-lg lg:text-xl">
          <bdi dir={bidiDir(album.title)}>{album.title}</bdi>
        </span>
        <span data-album-count className="mt-1 block text-sm text-ivory/85">{photoCountLabel(album.photoCount)}</span>
      </span>
    </Link>
  );
}
