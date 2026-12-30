"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

const send = (kind: "view" | "booking", path: string) => {
  const body = JSON.stringify({ kind, path });
  if (!navigator.sendBeacon?.("/api/hit", new Blob([body], { type: "application/json" }))) {
    void fetch("/api/hit", { method: "POST", body, keepalive: true }).catch(() => undefined);
  }
};

/** Counts page views and booking clicks (WhatsApp links, the /book form) for the dashboard's «الإحصائيات». */
export function SiteHits() {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const path = tab ? `${pathname}?tab=${tab}` : pathname;
  useEffect(() => {
    send("view", path);
  }, [path]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (a && /wa\.me|api\.whatsapp\.com/.test(a.getAttribute("href") ?? "")) send("booking", location.pathname);
    };
    const onSubmit = (e: SubmitEvent) => {
      if ((e.target as Element | null)?.matches?.("[data-booking-form]")) send("booking", location.pathname);
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);
  return null;
}
