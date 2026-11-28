import { PlainTextBlocks } from "@/components/ui/PlainTextBlocks";
import { detailSections, type DetailSection } from "@/lib/text-blocks";

function Dot() {
  return <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-gold" />;
}

function GiftIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" className="shrink-0 self-center text-gold-text">
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M5 12v9h14v-9M12 8c-2-4-6-4-6-1.5S10 8 12 8Zm0 0c2-4 6-4 6-1.5S14 8 12 8Z" />
    </svg>
  );
}

function SectionCard({ s }: { s: DetailSection }) {
  const wide = s.accent || !s.title;
  return (
    <section
      data-offer-section={s.title ?? ""}
      data-accent={s.accent ? "1" : undefined}
      className={`min-w-0 rounded-2xl border p-5 md:p-6 ${wide ? "sm:col-span-2" : ""} ${
        s.title ? "border-gold/35 bg-[#fffdf8] shadow-[0_10px_28px_-22px_rgb(60_45_20/0.5)]" : "border-transparent px-0 md:px-0"
      }`}
    >
      {s.title ? (
        <h3 className="flex items-baseline gap-2.5 font-display text-xl leading-snug font-bold text-on-cream">
          {s.accent ? <GiftIcon /> : null}
          {s.number ? (
            <span aria-hidden="true" className="text-gold-text">
              {s.number.toLocaleString("ar-PS")}.
            </span>
          ) : null}
          <span className="min-w-0">{s.title}</span>
        </h3>
      ) : null}
      {s.lines.length ? <p className="whitespace-pre-line text-on-cream">{s.lines.join("\n")}</p> : null}
      {s.items.length ? (
        <ul
          className={`text-on-cream ${s.title ? "mt-4 border-t border-cream-line pt-4" : ""} ${
            s.accent ? "grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:gap-x-10 lg:gap-y-2" : "space-y-2"
          }`}
        >
          {s.items.map((it, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <Dot />
              <span className="min-w-0">{it}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * The offer's own description (light /offers design), laid out as titled cards when the owner wrote it in sections
 * (numbered services with their details, «التسليمات والهدايا» with its list); otherwise the plain structured text.
 * Same words, same order — every line of the stored text is shown (see detailSections). Two columns from sm up, one
 * on phones; a deliveries/gifts section and untitled text take the full row so the reading order never jumps.
 */
export function OfferDetails({ text }: { text: string }) {
  const sections = detailSections(text);
  const titled = sections.filter((s) => s.title).length;
  if (titled < 2) return <PlainTextBlocks text={text} data-offer-description="" className="max-w-3xl text-lg text-on-cream [&_.text-ivory]:text-on-cream" />;
  return (
    <div data-offer-description="" className="grid gap-4 break-words [overflow-wrap:anywhere] sm:grid-cols-2 md:gap-5">
      {sections.map((s, i) => (
        <SectionCard key={i} s={s} />
      ))}
    </div>
  );
}
