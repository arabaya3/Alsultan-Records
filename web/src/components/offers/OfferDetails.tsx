import { PlainTextBlocks } from "@/components/ui/PlainTextBlocks";
import { detailSections, type DetailSection } from "@/lib/text-blocks";

function Part({ s }: { s: DetailSection }) {
  return (
    <section data-offer-section={s.title ?? ""} data-reveal="up" className={`min-w-0 border-t border-[rgb(22_27_41/0.2)] py-7 ${s.title ? "" : "sm:col-span-2"}`}>
      {s.title ? (
        <h3 className="m-0 flex items-baseline gap-3.5 font-amiri text-[22px] leading-[1.35] font-bold text-deep-ink lg:text-[27px]">
          {s.number ? <span className="text-gold-deep">{s.number}</span> : null}
          <span className="min-w-0">{s.title}</span>
        </h3>
      ) : null}
      {s.lines.length ? <p className="mt-2.5 mb-0 whitespace-pre-line text-stone-body">{s.lines.join("\n")}</p> : null}
      {s.items.length ? (
        <ul className="m-0 mt-2.5 flex list-none flex-col gap-1 p-0 text-base text-stone-body">
          {s.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** «التسليمات والهدايا» (the deliveries/gifts section the owner wrote): a Night 2 panel with a 2-column ✓ list. */
function Gifts({ s }: { s: DetailSection }) {
  return (
    <section data-offer-section={s.title ?? ""} data-accent="1" data-reveal="up" className="mt-6 bg-night-2 p-6 text-ivory sm:col-span-2 lg:p-10">
      <h3 className="m-0 font-amiri text-[21px] font-bold lg:text-[30px]">{s.title}</h3>
      {s.lines.length ? <p className="mt-2 mb-0 whitespace-pre-line">{s.lines.join("\n")}</p> : null}
      <ul className="m-0 mt-4 grid list-none gap-x-12 gap-y-2.5 p-0 text-base lg:grid-cols-2">
        {s.items.map((it, i) => (
          <li key={i} className="flex gap-2.5">
            <span aria-hidden="true" className="font-semibold text-gold before:content-['✓']" />
            <span className="min-w-0">{it}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The offer's own description (redesign v2): the numbered parts as a 2-column list (number in Gold deep, Amiri title,
 * the lines under it), then the deliveries/gifts section as a Night 2 panel. Same words, same order — every line of
 * the stored text is shown (detailSections). Without at least two titled parts: the plain structured text.
 */
export function OfferDetails({ text }: { text: string }) {
  const sections = detailSections(text);
  const titled = sections.filter((s) => s.title).length;
  if (titled < 2) return <PlainTextBlocks text={text} data-offer-description="" className="max-w-3xl text-lg text-deep-ink [&_.text-ivory]:text-deep-ink" />;
  return (
    <div data-offer-description="" className="grid gap-x-12 break-words [overflow-wrap:anywhere] sm:grid-cols-2">
      {sections.map((s, i) => (s.accent ? <Gifts key={i} s={s} /> : <Part key={i} s={s} />))}
    </div>
  );
}
