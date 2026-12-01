"use client";

import Link from "next/link";
import { useState } from "react";

type Pkg = { id: string; slug: string; name: string; desc: string | null; price: string; features: string[]; offer: { title: string; href: string } | null; ask: string | null };

/**
 * Phones (Mobile v2 «البكجات»): the comparison becomes a segmented selector (one button per package) showing one
 * package card: name, description, price, offer link, ✓ features and «استفسر عن هذا البكج».
 */
export function PackageCompareMobile({ packages }: { packages: Pkg[] }) {
  const [i, setI] = useState(0);
  const p = packages[i];
  if (!p) return null;
  return (
    <div data-package-compare-mobile>
      <div role="tablist" aria-label="اختر البكج" className="grid overflow-hidden rounded-[2px] border border-[rgb(20_26_40/0.2)] text-center text-sm" style={{ gridTemplateColumns: `repeat(${packages.length}, minmax(0, 1fr))` }}>
        {packages.map((x, n) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={n === i}
            onClick={() => setI(n)}
            className={`flex min-h-11 items-center justify-center px-2 ${n ? "border-r border-[rgb(20_26_40/0.2)]" : ""} ${n === i ? "bg-[#141a28] font-medium text-stone" : "text-deep-ink"}`}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div role="tabpanel" data-package-card-mobile={p.slug} className="mt-4 rounded-[2px] border border-[rgb(20_26_40/0.1)] bg-paper p-6">
        <h3 className="m-0 font-amiri text-[22px] leading-[1.4] font-bold">{p.name}</h3>
        {p.desc ? <p className="mt-1.5 mb-0 text-[15px] text-stone-muted">{p.desc}</p> : null}
        <div className="mt-3 font-semibold">{p.price}</div>
        {p.offer ? (
          <Link href={p.offer.href} className="mt-2 inline-block rounded-full bg-[#111727] px-3 py-1 text-[13px] text-gold no-underline">
            عليه عرض: {p.offer.title} ←
          </Link>
        ) : null}
        <ul className="m-0 mt-4 flex list-none flex-col p-0 text-[15px]">
          {p.features.map((f) => (
            <li key={f} className="flex gap-2.5 border-t border-[rgb(20_26_40/0.1)] py-2.5">
              <span aria-hidden="true" className="font-semibold text-gold-deep before:content-['✓']" />
              <span>{f}</span>
            </li>
          ))}
        </ul>
        {p.ask ? (
          <a href={p.ask} target="_blank" rel="noopener noreferrer" data-whatsapp-cta="" className="mt-3 flex h-12 items-center justify-center rounded-[2px] border border-[#141a28] text-[15px] font-medium text-deep-ink no-underline">
            استفسر عن هذا البكج
          </a>
        ) : null}
      </div>
    </div>
  );
}
