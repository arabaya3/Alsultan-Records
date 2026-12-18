import type { Metadata, Viewport } from "next";
import { Alexandria, Amiri, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { siteUrl, SITE_NAME_AR } from "@/features/public-content/site";

const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  variable: "--font-alexandria",
  display: "swap",
});

// Public display face (redesign v2, «الكادر»): headings on the public pages only; the admin keeps Alexandria.
const amiri = Amiri({
  subsets: ["arabic", "latin"],
  weight: ["400", "700"],
  variable: "--font-amiri-face",
  display: "swap",
});

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-arabic",
  display: "swap",
});

// Google Search Console ownership token (docs/seo-launch.md): set GOOGLE_SITE_VERIFICATION in Vercel, then redeploy.
// Nothing is emitted when it is not set (never an empty or made-up tag).
const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${SITE_NAME_AR} | تصوير وأفلام أعراس ومناسبات`,
    template: `%s | ${SITE_NAME_AR}`,
  },
  description:
    "ستوديو وتسجيلات السلطان في ميثلون – جنين: تصوير فوتوغرافي وأفلام أعراس وتنسيق مناسبات وDJ.",
  applicationName: SITE_NAME_AR,
  openGraph: {
    type: "website",
    locale: "ar_PS",
    siteName: SITE_NAME_AR,
    images: [{ url: "/brand/logo-main.webp", width: 900, height: 748, alt: SITE_NAME_AR }],
  },
  icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
  // iOS home-screen app (Android uses app/manifest.ts).
  appleWebApp: { capable: true, title: "السلطان", statusBarStyle: "black" },
  ...(googleVerification ? { verification: { google: googleVerification } } : {}),
};

export const viewport: Viewport = {
  themeColor: "#0a0e1a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${alexandria.variable} ${amiri.variable} ${plexArabic.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
