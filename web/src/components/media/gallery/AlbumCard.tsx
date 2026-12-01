import Link from "next/link";
import { photoUrl, type PhotoAlbum } from "@/features/public-content/gallery-model";
import { arNum } from "@/features/public-content/labels";
import { stripEmoji } from "@/lib/strip-emoji";
import { bidiDir } from "@/lib/bidi";

export { arNum };
export const photoCountLabel = (n: number) => (n === 1 ? "صورة واحدة" : n === 2 ? "صورتان" : n <= 10 ? `${arNum(n)} صور` : `${arNum(n)} صورة`);

/** Variants fit inside a square (thumb 480px, display 1600px), so in this 2:3 frame the thumb is sharp up to ~320px
 *  of rendered width and the display up to ~1066px — the srcset widths say exactly that, the browser picks. */
/** One column of a grid inside the content width (max 1440px, gutters 2×3.5rem, 24px gaps). */
export const coverColumn = (cols: number) => `calc((min(100vw, 1440px) - 7rem - ${(cols - 1) * 24}px) / ${cols})`;
const COVER_SIZES = `(max-width: 767px) 50vw, (max-width: 1023px) 33vw, ${coverColumn(4)}`;

/** Album frame (redesign v2): the whole cover in a reserved 2:3 frame (Night 2 behind; object-contain, never cropped)
 *  revealed with the shutter wipe and scaled 1.04 on hover; then the title (16/500, emoji stripped) and the photo count.
 *  Through the gated /p route (display/thumb variants, never the original). */
export function AlbumCard({ album, priority = false, sizes = COVER_SIZES, delay = 0 }: { album: PhotoAlbum; priority?: boolean; sizes?: string; delay?: number }) {
  const title = stripEmoji(album.title);
  return (
    <Link href={`/work/albums/${album.slug}`} data-album-card={album.slug} className="v2-zoom flex h-full flex-col gap-3 text-ivory no-underline hover:text-ivory">
      <span data-reveal="wipe" data-delay={String(delay)} className="relative block aspect-[2/3] overflow-hidden bg-night-2">
        {album.coverId ? (
          // Gated, short-lived same-origin bytes: plain <img> (no optimizer cache in the withdrawal path).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl(album.coverId, "display")}
            srcSet={`${photoUrl(album.coverId, "thumb")} 320w, ${photoUrl(album.coverId, "display")} 1066w`}
            sizes={sizes}
            alt=""
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            className="absolute inset-0 size-full object-contain"
          />
        ) : null}
      </span>
      <span>
        <span className="block text-base leading-normal font-medium break-words">
          <bdi dir={bidiDir(title)}>{title}</bdi>
        </span>
        <span className="block text-sm text-ivory-muted">{photoCountLabel(album.photoCount)}</span>
      </span>
    </Link>
  );
}
