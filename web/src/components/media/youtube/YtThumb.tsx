"use client";

/**
 * YouTube still with a fallback (redesign v2): maxresdefault for large cards, sddefault when a video has no maxres
 * image (YouTube then serves a 120×90 grey placeholder, detected by its width). Cards use mqdefault directly.
 */
export function YtThumb({ id, quality, className }: { id: string; quality: "maxresdefault" | "mqdefault"; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://i.ytimg.com/vi/${id}/${quality}.jpg`}
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (quality === "maxresdefault" && img.naturalWidth <= 120 && !img.dataset.fallback) {
          img.dataset.fallback = "1";
          img.src = `https://i.ytimg.com/vi/${id}/sddefault.jpg`;
        }
      }}
      onError={(e) => {
        const img = e.currentTarget;
        if (!img.dataset.fallback) {
          img.dataset.fallback = "1";
          img.src = `https://i.ytimg.com/vi/${id}/sddefault.jpg`;
        }
      }}
    />
  );
}
