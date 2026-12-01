"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";
import { parseYouTubeId, youTubeThumbUrl } from "@/lib/youtube";
import { fetchYouTubeTitle } from "./youtube-meta";

const inputCls = "h-12 rounded-adm border bg-white px-3 text-start";

/**
 * «رابط الفيديو على يوتيوب» + «العنوان» (design handoff): pasting a valid link shows the video's thumbnail and fills
 * an empty title from YouTube; the admin can still change it. A link that is not YouTube is flagged under the field
 * at once (the server checks again on save).
 */
export function YouTubeFields({ defaultLink = "", defaultTitle = "", titleHint }: { defaultLink?: string; defaultTitle?: string; titleHint?: string }) {
  const linkId = useId();
  const titleId = useId();
  const [link, setLink] = useState(defaultLink);
  const [title, setTitle] = useState(defaultTitle);
  const [filled, setFilled] = useState(false);
  const asked = useRef<string | null>(null);
  const id = parseYouTubeId(link.trim());
  const bad = link.trim() !== "" && !id;

  async function onLink(v: string) {
    setLink(v);
    const next = parseYouTubeId(v.trim());
    if (!next || asked.current === next || title.trim()) return;
    asked.current = next;
    const t = await fetchYouTubeTitle(next);
    if (t) {
      setTitle((cur) => (cur.trim() ? cur : t));
      setFilled(true);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-[5px]">
        <label htmlFor={linkId} className="font-medium">
          رابط الفيديو على يوتيوب
        </label>
        <input
          id={linkId}
          name="youtube"
          required
          maxLength={500}
          dir="ltr"
          value={link}
          onChange={(e) => void onLink(e.target.value)}
          placeholder="https://youtu.be/…"
          aria-invalid={bad || undefined}
          aria-describedby={`${linkId}-hint`}
          className={`${inputCls} ${bad ? "border-adm-danger" : "border-adm-ink/22"}`}
        />
        {id ? (
          <div className="flex items-center gap-3 rounded-adm bg-adm-pub-bg p-2.5" data-testid="youtube-found">
            <Image src={youTubeThumbUrl(id)} alt="" width={120} height={68} className="aspect-video w-[120px] rounded object-cover" />
            <span className="text-sm text-adm-pub">{filled ? "وجدنا الفيديو. العنوان والصورة أُخذا من يوتيوب تلقائياً." : "وجدنا الفيديو. الصورة تؤخذ من يوتيوب تلقائياً."}</span>
          </div>
        ) : null}
        {bad ? (
          <span role="alert" className="text-sm text-adm-danger-text">
            هذا ليس رابط يوتيوب صحيحاً. انسخه من شريط العنوان في يوتيوب.
          </span>
        ) : null}
        <span id={`${linkId}-hint`} className="text-[13px] text-adm-muted">
          انسخ الرابط من يوتيوب والصقه هنا.
        </span>
      </div>
      <div className="flex flex-col gap-[5px]">
        <label htmlFor={titleId} className="font-medium">
          العنوان
        </label>
        <input
          id={titleId}
          name="title"
          required
          minLength={2}
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={`${inputCls} border-adm-ink/22`}
        />
        <span className="text-[13px] text-adm-muted">{titleHint ?? "يُملأ من يوتيوب تلقائياً، ويمكنك تغييره."}</span>
      </div>
    </>
  );
}
