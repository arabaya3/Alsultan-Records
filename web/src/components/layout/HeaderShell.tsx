"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Fixed header frame (redesign v2): transparent over the first scene, a night background with a bottom line fades in
 * after 60px of scroll (240ms). On the home page the WhatsApp button stays hidden until then.
 */
export function HeaderShell({ children }: { children: ReactNode }) {
  const home = usePathname() === "/";
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      setScrolled(window.scrollY > 60);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <header data-site-header className="v2-header fixed inset-x-0 top-0 z-30 h-[var(--header-h)] text-ivory" data-scrolled={scrolled ? "1" : "0"} data-home={home ? "1" : "0"}>
      <div aria-hidden="true" className="v2-header__bg absolute inset-0 border-b border-[rgb(236_226_208/0.12)] bg-[rgb(10_14_26/0.94)]" />
      {children}
    </header>
  );
}
