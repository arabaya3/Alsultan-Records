"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { photoUrl } from "@/features/public-content/gallery-model";
import { AlbumGallery } from "./AlbumGallery";
import { photoCountLabel } from "./AlbumCard";
import { SelfieSearch, type SelfieAlbumResult } from "./SelfieSearch";

const dateAr = (d: string | null) => {
  if (!d) return null;
  const t = new Date(`${d}T12:00:00Z`);
  return Number.isNaN(t.getTime()) ? null : t.toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
};

/**
 * «شاهد كل صورك»: the selfie search across every published album, results grouped by album (best match first).
 * Results live only in this page's memory: nothing is put in the address or in storage.
 */
export function MyPhotos() {
  const [albums, setAlbums] = useState<SelfieAlbumResult[] | null>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (albums) headRef.current?.focus();
  }, [albums]);
  const total = albums?.reduce((n, a) => n + a.photos.length, 0) ?? 0;

  return (
    <div data-my-photos>
      <SelfieSearch scopeText="بكل ألبوماتنا" label={albums ? "جرّب سيلفي ثاني" : "صوّر سيلفي ولاقي صورك"} onResult={setAlbums} className={buttonClasses({ size: "lg" })} />
      {albums ? (
        <div className="mt-10">
          <h2 ref={headRef} tabIndex={-1} className="m-0 font-amiri text-[30px] leading-[1.3] font-bold outline-none md:text-[38px]">
            صورك
          </h2>
          <p role="status" className="m-0 mt-1 text-[15px] text-ivory-muted">
            {total ? `${photoCountLabel(total)} في ${albums.length === 1 ? "ألبوم واحد" : albums.length === 2 ? "ألبومين" : `${albums.length} ألبومات`}` : "ما لقينا صور إلك بالألبومات المنشورة. جرّب صورة أوضح لوجهك بإضاءة كويسة."}
          </p>
          {albums.map((a) => (
            <section key={a.id} aria-labelledby={`mine-${a.id}`} data-my-photos-album={a.slug} className="mt-12">
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h3 id={`mine-${a.id}`} className="m-0 font-amiri text-2xl font-bold lg:text-[30px]">
                  <Link href={`/work/albums/${a.slug}`} className="text-ivory no-underline hover:text-gold">
                    <bdi>{a.title}</bdi>
                  </Link>
                </h3>
                <span className="text-[15px] text-ivory-muted">{[dateAr(a.date), photoCountLabel(a.photos.length)].filter(Boolean).join(" · ")}</span>
              </div>
              <AlbumGallery
                albumTitle={a.title}
                sourceLabel={null}
                sourceUrl={null}
                actions={false}
                photos={a.photos.map((p) => ({ id: p.id, thumb: photoUrl(p.id, "thumb"), display: photoUrl(p.id, "display"), width: p.width, height: p.height, alt: `صورة من ${a.title}` }))}
              />
              <Link href={`/work/albums/${a.slug}`} className="mt-4 inline-flex min-h-11 items-center text-[15px] text-gold no-underline hover:underline">
                افتح الألبوم كامل ←
              </Link>
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}
