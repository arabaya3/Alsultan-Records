"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { isYouTubeId } from "@/lib/youtube";
import { YtThumb } from "./YtThumb";
import { YouTubeDialog, type DialogVideo } from "./YouTubeDialog";
import { bidiDir } from "@/lib/bidi";
import { stripEmoji } from "@/lib/strip-emoji";

export type CardVideo = DialogVideo & {
  /** e.g. "٩ د" */
  duration?: string | null;
  meta?: string | null;
  /** Owner-chosen cover (same-origin /p/<photo>/thumb); defaults to the YouTube thumbnail. */
  coverSrc?: string | null;
};

/**
 * Work card (redesign v2): 16:9 frame (Night 2 behind), the image scales 1.04 on hover inside it, a bottom-right tag
 * with a gold play triangle and the duration; title 17/500 (24 for the large card) and the categories in one muted
 * line. No iframe until the visitor clicks (dialog), or the reels viewer link when that mode is on.
 */
export function YouTubeCard({
  video,
  priority = false,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  reelHref,
  large = false,
}: {
  video: CardVideo;
  priority?: boolean;
  sizes?: string;
  tone?: "light" | "dark";
  /** Reels mode: the card opens the viewer on this clip (a real link carrying `reel=`) instead of the dialog. */
  reelHref?: string;
  /** The first card of an unfiltered grid spans two columns and two rows. */
  large?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (!isYouTubeId(video.youtubeId)) return null;
  const shownTitle = stripEmoji(video.title);
  const cats = video.categories?.map((c) => c.title).join(" · ");
  const inner = (
    <>
      {/* Large (first card of the videos grid): on desktop the still fills the height of the two cards beside it,
          so both columns end on the same line. */}
      <span className={`relative block aspect-video overflow-hidden bg-night-2 ${large ? "lg:aspect-auto lg:min-h-0 lg:flex-1" : ""}`}>
        {large && !video.coverSrc ? (
          // Desktop: the box is taller than 16:9 (see below), so the still is shown whole over a blurred copy of itself.
          <Image src={`https://i.ytimg.com/vi/${video.youtubeId}/mqdefault.jpg`} alt="" fill unoptimized aria-hidden="true" sizes="66vw" className="hidden scale-110 object-cover opacity-60 blur-2xl lg:block" />
        ) : null}
        {large && !video.coverSrc ? (
          // 16:9 maxres still (sddefault is 4:3 with black bands, which show once the still is contained).
          <YtThumb id={video.youtubeId} quality="maxresdefault" className="absolute inset-0 size-full object-cover lg:object-contain" />
        ) : (
          <Image
            src={video.coverSrc ?? `https://i.ytimg.com/vi/${video.youtubeId}/mqdefault.jpg`}
            alt=""
            fill
            unoptimized
            priority={priority}
            sizes={sizes}
            // An owner-chosen album photo is shown whole (contain); the YouTube still is 16:9.
            className={video.coverSrc ? "object-contain" : "object-cover"}
          />
        )}
        {video.duration ? (
          <span data-card-duration className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-2 bg-[rgb(10_14_26/0.8)] px-2.5 py-1 text-[13px] text-ivory">
            <span aria-hidden="true" className="h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-gold" />
            {video.duration}
          </span>
        ) : null}
      </span>
      <span className="mt-3.5 block">
        <span data-card-title title={video.title} className={`block leading-normal font-medium break-words text-ivory ${large ? "text-2xl" : "text-[17px]"}`}>
          <span className="sr-only">تشغيل: </span>
          <bdi dir={bidiDir(shownTitle)}>{shownTitle}</bdi>
        </span>
        {cats ? <span data-card-cats className="mt-1 block text-sm text-ivory-muted">{cats}</span> : null}
        {video.meta ? <span className="mt-1 block text-sm text-ivory-muted">{video.meta}</span> : null}
      </span>
    </>
  );
  return (
    <article data-work-card={video.youtubeId} data-reveal="up" className="flex h-full flex-col">
      {reelHref ? (
        // tabIndex: Safari only focuses a link that has one, and closing reels mode returns focus here.
        <Link href={reelHref} scroll={false} tabIndex={0} data-reel-card={video.youtubeId} data-youtube-card={video.youtubeId} className={`v2-zoom block w-full text-start no-underline ${large ? "lg:flex lg:flex-1 lg:flex-col" : ""}`}>
          {inner}
        </Link>
      ) : (
        <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" data-youtube-card={video.youtubeId} className={`v2-zoom block w-full text-start ${large ? "lg:flex lg:flex-1 lg:flex-col" : ""}`}>
          {inner}
        </button>
      )}
      {reelHref ? null : <YouTubeDialog video={open ? video : null} onClose={() => setOpen(false)} returnFocus={triggerRef} />}
    </article>
  );
}
