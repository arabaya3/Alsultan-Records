"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Public album page while live: light polling (the page itself is cached and tagged; new photos expire the tag). */
export const PUBLIC_POLL_MS = 5_000;

/** Re-reads the server-rendered photo list every 5 s while the album is live and the tab is visible. */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, PUBLIC_POLL_MS);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
