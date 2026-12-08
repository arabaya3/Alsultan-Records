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
      <aside className="flex flex-[1_1_320px] flex-col items-center justify-center gap-4 bg-adm-night px-8 py-12 text-center text-adm-side-text">
        <Logo height={110} priority />
        <p className={`${amiri.className} text-[34px] leading-[1.3]`}>ستوديو وتسجيلات السلطان</p>
        <p className="max-w-[320px] text-[#a7a9b4]">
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
