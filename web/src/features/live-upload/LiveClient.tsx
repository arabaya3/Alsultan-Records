"use client";

import { useEffect, useState } from "react";
import { btn } from "@/features/admin/ui";
import { liveStatus } from "./actions";

const ADMIN_POLL_MS = 10_000;

/** «وصلت N صورة» while live, polled every 10 s (only while the tab is visible). */
export function LiveCounter({ albumId }: { albumId: string }) {
  const [c, setC] = useState<{ received: number; ready: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const r = await liveStatus(albumId).catch(() => null);
      if (alive && r) setC(r);
    };
    void tick();
    const t = setInterval(tick, ADMIN_POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [albumId]);
  return (
    <p className="m-0 text-base" role="status" aria-live="polite" data-testid="album-live-count">
      {c ? (
        <>
          وصلت <strong>{c.received}</strong> صورة منذ بدء البث · <strong>{c.ready}</strong> جاهزة
        </>
      ) : (
        "…"
      )}
    </p>
  );
}

export function QrActions({ svg, fileName }: { svg: string; fileName: string }) {
  const download = () => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const print = () => {
    const w = window.open("", "_blank", "width=600,height=700");
    if (!w) return;
    w.document.title = fileName;
    const box = w.document.createElement("div");
    box.style.cssText = "display:flex;align-items:center;justify-content:center;height:95vh";
    const img = w.document.createElement("img");
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    img.style.cssText = "width:80vmin;height:80vmin";
    img.alt = "QR";
    img.onload = () => w.print();
    box.appendChild(img);
    w.document.body.appendChild(box);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn("secondary")} onClick={download} data-testid="album-live-qr-download">
        تنزيل الرمز
      </button>
      <button type="button" className={btn("ghost")} onClick={print}>
        طباعة
      </button>
    </div>
  );
}
