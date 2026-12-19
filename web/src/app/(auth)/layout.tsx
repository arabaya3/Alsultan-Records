import type { Metadata } from "next";
import { Amiri } from "next/font/google";
import { Logo } from "@/components/brand/Logo";

export const metadata: Metadata = {
  // Dashboard home-screen app (the public site has its own manifest).
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: "لوحة السلطان", statusBarStyle: "black" }, robots: { index: false, follow: false } };

// Amiri 700 only on the login brand panel (design handoff).
const amiri = Amiri({ weight: "700", subsets: ["arabic"], display: "swap" });

/** Login and account pages (design handoff): night brand panel naming both audiences, then the form. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="adm-ui flex min-h-dvh flex-wrap bg-adm-ground text-adm-ink">
      <aside className="relative z-10 flex flex-[1_1_320px] flex-col items-center justify-center gap-4 bg-adm-night px-8 py-12 text-center text-adm-side-text">
        {/* Side by side only: a slow wave instead of a straight edge between the night panel and the form (owner, 2026-12-18). */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -end-16 hidden w-16 overflow-hidden min-[700px]:block">
          <svg viewBox="0 0 64 400" preserveAspectRatio="none" className="auth-wave block h-[200%] w-full text-adm-night">
            <path d="M64 0 L32 0 C10 33.333333333333336 10 66.66666666666666 32 100 C54 133.33333333333334 54 166.66666666666666 32 200 C10 233.33333333333334 10 266.6666666666667 32 300 C54 333.3333333333333 54 366.6666666666667 32 400 L64 400 Z" fill="currentColor" />
          </svg>
        </div>
        {/* Brand block motion (owner, 2026-12-18): a soft gold glow that breathes, the logo floating gently, the lines rising in. */}
        <div aria-hidden="true" className="auth-glow pointer-events-none absolute top-1/2 left-1/2 size-[min(420px,80vw)] -translate-1/2 rounded-full" />
        <div className="auth-float relative">
          <Logo height={110} priority />
        </div>
        <p className={`${amiri.className} auth-rise relative text-[34px] leading-[1.3]`}>ستوديو وتسجيلات السلطان</p>
        <p className="auth-rise auth-rise-2 relative max-w-[320px] text-[#a7a9b4]">
          للعملاء: صورك وأفلامك وعقودك في مكان واحد.
          <br />
          لفريق الاستوديو: إدارة الموقع والمناسبات.
        </p>
      </aside>
      <main id="main" tabIndex={-1} className="flex flex-[1_1_380px] items-center justify-center px-6 py-12">
        <div className="flex w-full max-w-[400px] flex-col gap-[18px]">{children}</div>
      </main>
    </div>
  );
}
