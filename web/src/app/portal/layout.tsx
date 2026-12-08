import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { LogoutButton } from "@/features/auth/components/LogoutButton";

export const metadata: Metadata = {
  // Dashboard home-screen app (the public site has its own manifest).
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: "لوحة السلطان", statusBarStyle: "black" },
  title: { default: "بوابة العميل", template: "%s | بوابة العميل" },
  robots: { index: false, follow: false },
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-adm-night text-adm-side-text">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-adm-gold focus:px-4 focus:py-2 focus:text-ink"
        >
          تخطَّ إلى المحتوى
        </a>
        <div className="mx-auto flex h-20 w-full max-w-[var(--content-max)] items-center gap-6 px-[var(--gutter)]">
          <Logo height={52} />
          <nav aria-label="البوابة">
            <Link href="/portal" className="inline-flex min-h-11 items-center font-semibold transition-colors hover:text-adm-gold">
              مناسباتي
            </Link>
          </nav>
          <div className="ms-auto">
            <LogoutButton className="min-h-11 rounded-sm border border-ink-line px-4 text-sm transition-colors hover:border-adm-gold disabled:opacity-60" />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="adm-ui flex-1 bg-adm-ground text-adm-ink">
        {children}
      </main>
    </>
  );
}
