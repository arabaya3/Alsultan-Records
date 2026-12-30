import { Announcements } from "@/components/layout/Announcements";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { PageCut } from "@/components/motion/PageCut";
import { RevealObserver } from "@/components/motion/RevealObserver";
import { SiteHits } from "@/features/site-stats/SiteHits";
import { Suspense } from "react";

/**
 * Public theme scope (redesign v2 «الكادر»): `.site-public` = night background, warm ivory text, the v2 tokens
 * (globals.css). The fixed, transparent header overlays the first scene, so the page itself starts under it.
 * The top «عرض لفترة محدودة» strip and the opening animation are gone (handoff README); the current offer is in the
 * phone menu and in the home offer section. Owner announcements stay (admin «الإعلانات»).
 */
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="site-public flex flex-1 flex-col bg-night font-sans text-ivory">
      <Header />
      <div className="pt-[var(--header-h)]">
        <Announcements />
      </div>
      <main id="main" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <Footer />
      <RevealObserver />
      <PageCut />
      <Suspense fallback={null}>
        <SiteHits />
      </Suspense>
    </div>
  );
}
