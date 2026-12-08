"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** While the analysis runs, the admin page re-reads its numbers every few seconds (nothing else changes on screen). */
export function PeoplePoll({ active, everyMs = 5000 }: { active: boolean; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => window.clearInterval(t);
  }, [active, everyMs, router]);
  return null;
}
