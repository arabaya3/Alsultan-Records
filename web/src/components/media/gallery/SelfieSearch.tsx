"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/Button";

/** One album of results, as POST /api/selfie-search returns it (features/selfie-search/server.ts). */
export type SelfieAlbumResult = { id: string; slug: string; title: string; date: string | null; photos: { id: string; width: number | null; height: number | null }[] };

type Step = "consent" | "camera" | "searching" | "error";

const MESSAGES: Record<string, string> = {
  no_face: "ما لقينا وجه واضح بالصورة. جرّب صورة لوجهك من قريب وبإضاءة كويسة.",
  many_faces: "في أكثر من وجه بالصورة. صوّر وجهك لحالك وجرّب مرة ثانية.",
  too_big: "الصورة كبيرة كثير (الحد ٥ ميغابايت). جرّب صورة ثانية.",
  bad_image: "ما قدرنا نقرأ الصورة. استعمل صورة JPEG أو PNG أو WebP.",
  rate_limited: "جرّبت كثير بوقت قصير. استنى شوي وجرّب مرة ثانية.",
  album: "هذا الألبوم مش متاح حالياً.",
  unavailable: "البحث مش متاح هلّق. جرّب بعد شوي.",
};
const MAX_EDGE = 1280;

/** A camera frame or a chosen file → a JPEG of at most MAX_EDGE px (smaller upload; the original file is not sent). */
async function toJpeg(source: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  canvas.width = canvas.height = 0;
  return blob;
}

async function fileToJpeg(file: File): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const out = await toJpeg(bmp, bmp.width, bmp.height);
    bmp.close();
    return out;
  } catch {
    // a format the browser cannot decode here: the server checks the type itself
    return file;
  }
}

/**
 * «لاقي صوري»: consent first, then the front camera (or a photo from the device), then the search.
 * The selfie is sent once to /api/selfie-search and is not kept here either: no preview is stored, the camera is
 * stopped as soon as the photo is taken, and the blob is dropped after the request.
 */
export function SelfieSearch({
  albumSlug,
  label = "لاقي صوري",
  scopeText,
  onResult,
  className,
  inline = false,
}: {
  albumSlug?: string;
  label?: string;
  /** «بهالألبوم» / «بكل ألبوماتنا» */
  scopeText: string;
  onResult: (albums: SelfieAlbumResult[]) => void;
  className?: string;
  /** Show the steps in the page (the album's «لاقي صوري» tab) instead of a button that opens a dialog. */
  inline?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("consent");
  const [error, setError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const uid = useId();

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  const open = () => {
    setStep("consent");
    setError("");
    dialogRef.current?.showModal();
  };
  const close = () => {
    stopCamera();
    dialogRef.current?.close();
    if (inline) setStep("consent");
  };

  const send = async (blob: Blob | null) => {
    if (!blob) {
      setError(MESSAGES.bad_image);
      setStep("error");
      return;
    }
    setStep("searching");
    try {
      const body = new FormData();
      body.append("image", blob, "selfie.jpg");
      if (albumSlug) body.append("album", albumSlug);
      const res = await fetch("/api/selfie-search", { method: "POST", body, cache: "no-store" });
      const data = (await res.json().catch(() => null)) as { ok: boolean; reason?: string; albums?: SelfieAlbumResult[] } | null;
      if (data?.ok && data.albums) {
        close();
        onResult(data.albums);
        return;
      }
      setError(MESSAGES[data?.reason ?? ""] ?? MESSAGES.unavailable);
    } catch {
      setError("انقطع الاتصال. تأكد من الإنترنت وجرّب مرة ثانية.");
    }
    setStep("error");
  };

  const startCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      fileRef.current?.click();
      return;
    }
    setStep("camera");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
      }
      setCameraReady(true);
    } catch {
      stopCamera();
      setError("ما قدرنا نفتح الكاميرا. اسمح للموقع باستعمال الكاميرا، أو اختر صورة من جهازك.");
      setStep("error");
    }
  };

  const capture = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const blob = await toJpeg(v, v.videoWidth, v.videoHeight);
    stopCamera();
    await send(blob);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    await send(await fileToJpeg(file));
  };

  const titleId = `${uid}-title`;
  const steps = (
    <>
      {step === "consent" ? (
        <>
          <p data-selfie-consent className="m-0 text-base leading-relaxed text-ivory-2">
            بنستعمل صورتك بس للبحث عن صورك {scopeText}. ما بنحفظها.
          </p>
          <div className="flex flex-col gap-3">
            <button type="button" data-selfie-camera onClick={() => void startCamera()} className={buttonClasses({ className: "w-full" })}>
              موافق، افتح الكاميرا
            </button>
            <button type="button" data-selfie-file onClick={() => fileRef.current?.click()} className={buttonClasses({ variant: "outline", className: "w-full" })}>
              موافق، صوّر أو اختر صورة من جهازك
            </button>
          </div>
        </>
      ) : null}

      <div hidden={step !== "camera"} className="flex flex-col gap-4">
        <div className="relative aspect-square w-full overflow-hidden rounded-md bg-black">
          {/* mirrored like a mirror; the captured frame is not mirrored (it does not matter for matching) */}
          <video ref={videoRef} playsInline muted autoPlay aria-label="معاينة الكاميرا الأمامية" className="size-full -scale-x-100 object-cover" />
          {!cameraReady ? <p className="absolute inset-0 m-0 flex items-center justify-center text-sm text-ivory-muted">جارٍ فتح الكاميرا…</p> : null}
        </div>
        <p className="m-0 text-sm text-ivory-muted">خلّي وجهك لحاله بالصورة وبإضاءة كويسة.</p>
        <button type="button" data-selfie-capture disabled={!cameraReady} onClick={() => void capture()} className={buttonClasses({ className: "w-full" })}>
          التقط الصورة
        </button>
      </div>

      {step === "searching" ? (
        <p role="status" aria-live="polite" data-selfie-searching className="m-0 py-6 text-center text-base">
          جارٍ البحث عن صورك…
        </p>
      ) : null}

      {step === "error" ? (
        <div className="flex flex-col gap-4">
          <p role="alert" data-selfie-error className="m-0 text-base text-[#ffb4a8]">
            {error}
          </p>
          <button type="button" onClick={() => void startCamera()} className={buttonClasses({ className: "w-full" })}>
            جرّب مرة ثانية بالكاميرا
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className={buttonClasses({ variant: "outline", className: "w-full" })}>
            صوّر أو اختر صورة من جهازك
          </button>
        </div>
      ) : null}

      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="user" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e)} />
    </>
  );
  if (inline)
    return (
      <div data-selfie-inline data-step={step} className="flex max-w-md flex-col gap-5">
        {steps}
      </div>
    );
  return (
    <>
      <button type="button" data-selfie-open onClick={open} className={className ?? buttonClasses({ variant: "outline" })}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
          <circle cx="12" cy="11" r="3.2" />
          <path d="M7.5 17.5c1-1.8 2.7-2.7 4.5-2.7s3.5.9 4.5 2.7" />
        </svg>
        {label}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        data-selfie-dialog
        data-step={step}
        onClose={stopCamera}
        className="m-auto w-[min(92vw,28rem)] rounded-lg border border-hairline-gold bg-night-deep p-0 text-ivory backdrop:bg-black/75"
      >
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="m-0 font-amiri text-[26px] leading-[1.3] font-bold">
              {label}
            </h2>
            <button type="button" onClick={close} aria-label="إغلاق" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-2xl text-ivory-muted hover:text-gold">
              ×
            </button>
          </div>

          {steps}
        </div>
      </dialog>
    </>
  );
}
