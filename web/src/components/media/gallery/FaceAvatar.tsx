/* eslint-disable @next/next/no-img-element -- gated same-origin bytes (/p route) or a short-lived signed URL (admin) */

/** Face box in fractions of the photo: [x, y, width, height], top-left origin. */
export type FaceBox = readonly [number, number, number, number];

/**
 * Where to place the whole photo inside a square frame so the face fills it (pure; unit-tested).
 * The frame shows `margin` × the face's larger side; the photo is never scaled below "cover", and the frame never
 * leaves the photo (a face at the edge is simply off-centre). Values are percentages of the frame's side.
 */
export function faceCrop(box: FaceBox, photo: { width: number | null; height: number | null }, margin = 1.9) {
  const W = photo.width && photo.width > 0 ? photo.width : 3;
  const H = photo.height && photo.height > 0 ? photo.height : 2;
  const [x, y, w, h] = box;
  const side = Math.max(w * W, h * H) * margin; // photo pixels shown across the frame
  const kx = Math.max(W / Math.max(side, 1e-6), 1, W / H); // photo width in frame sides
  const ky = (kx * H) / W;
  const clamp = (v: number, lo: number) => Math.min(0, Math.max(lo, v));
  return {
    width: kx * 100,
    height: ky * 100,
    left: clamp(0.5 - (x + w / 2) * kx, 1 - kx) * 100,
    top: clamp(0.5 - (y + h / 2) * ky, 1 - ky) * 100,
  };
}

/**
 * A person's representative picture: the real album photo, framed on the face (CSS only — no separate face file is
 * ever stored or served). `box` missing → the photo centred (cover). Decorative: the name is next to it.
 */
export function FaceAvatar({
  src,
  box,
  width,
  height,
  size,
  className = "",
}: {
  src: string | null;
  box: FaceBox | null;
  width: number | null;
  height: number | null;
  /** CSS size of the round frame, e.g. "5.5rem". */
  size: string;
  className?: string;
}) {
  const c = box ? faceCrop(box, { width, height }) : null;
  return (
    <span aria-hidden="true" className={`relative block shrink-0 overflow-hidden rounded-full bg-surface-2 ${className}`} style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={c ? "absolute max-w-none" : "absolute inset-0 size-full object-cover"}
          style={c ? { width: `${c.width}%`, height: `${c.height}%`, left: `${c.left}%`, top: `${c.top}%` } : undefined}
        />
      ) : null}
    </span>
  );
}
