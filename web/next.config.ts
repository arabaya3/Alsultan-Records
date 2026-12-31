import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabase = supabaseUrl ? new URL(supabaseUrl) : null;
const supabaseOrigin = supabase?.origin ?? "";
const supabaseWs = supabaseOrigin.replace(/^http/, "ws");
// Hosted projects: album uploads use the direct storage hostname (<ref>.storage.supabase.co, recommended for large
// files) — see src/features/albums-admin/upload-engine.ts. Only that exact host is allowed, never a wildcard.
// Album uploads and admin previews can go straight to the S3 bucket (its host only; the keys never leave the server).
const s3Url = process.env.S3_ENDPOINT && process.env.S3_BUCKET ? new URL(process.env.S3_ENDPOINT) : null;
const s3Origin = !s3Url ? "" : process.env.S3_FORCE_PATH_STYLE === "1" ? s3Url.origin : `${s3Url.protocol}//${process.env.S3_BUCKET}.${s3Url.host}`;
const storageDirect = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseOrigin) ? supabaseOrigin.replace(".supabase.co", ".storage.supabase.co") : "";

// Next injects inline bootstrap scripts; moving to a nonce-based CSP via proxy.ts would allow
// dropping 'unsafe-inline' at the cost of disabling static rendering. Tracked in docs/security-model.md.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://i.ytimg.com ${supabaseOrigin} ${s3Origin}`.trimEnd(),
  `media-src 'self' blob: ${supabaseOrigin} ${s3Origin}`.trimEnd(),
  "font-src 'self'",
  `connect-src 'self' ${supabaseOrigin} ${storageDirect} ${s3Origin} ${supabaseWs} https://challenges.cloudflare.com`.replace(/\s+/g, " "),
  "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  // E2E_HTTP_STORAGE: local test builds whose S3 emulator only speaks http (never set in production).
  ...(isDev || process.env.E2E_HTTP_STORAGE === "1" ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).origin : "";
const OLD_HOST = "sultan-records.vercel.app";

/** What the face worker reads at runtime: the models and the Linux build of ONNX Runtime. */
const FACE_FILES = [
  "./models/face/*.onnx",
  "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**",
  "./node_modules/onnxruntime-node/dist/**",
  "./node_modules/onnxruntime-node/package.json",
  "./node_modules/onnxruntime-common/dist/**",
  "./node_modules/onnxruntime-common/package.json",
];

const nextConfig: NextConfig = {
  async redirects() {
    // The services pages were removed (the packages page covers them): old links and search results land there.
    const removed = [
      // Browsers still ask for /favicon.ico on their own: send them to the studio icon.
      { source: "/favicon.ico", destination: "/icons/icon-192.png", permanent: true },
      { source: "/services", destination: "/packages", permanent: true },
      { source: "/services/:slug", destination: "/packages", permanent: true },
      { source: "/admin/content/services", destination: "/admin/content/process", permanent: false },
      { source: "/admin/content/services/:id", destination: "/admin/content/process", permanent: false },
    ];
    if (!siteOrigin || new URL(siteOrigin).host === OLD_HOST) return removed;
    return [{ source: "/:path((?!api/|_next/).*)", has: [{ type: "host", value: OLD_HOST }], destination: `${siteOrigin}/:path`, permanent: true }, ...removed];
  },
  // RAW decoding (src/features/photo-processing/raw.ts): LibRaw as WebAssembly, loaded at runtime from
  // node_modules; its .wasm must ship with every function that runs the photo worker.
  // Face grouping (src/features/face-grouping/model.ts): ONNX Runtime is a native addon loaded at runtime, and the
  // two model files are read from disk; both must ship with the functions that run the face worker. The addon
  // carries binaries for every platform (~300 MB): only Linux x64 (the server) is kept in the bundle.
  serverExternalPackages: ["libraw-wasm", "onnxruntime-node"],
  outputFileTracingIncludes: {
    "/api/jobs/process-photos": ["./node_modules/libraw-wasm/dist/**", "./node_modules/libraw-wasm/package.json"],
    // keys are globs: brackets escaped so `[id]` is the literal route segment, not a character class
    "/admin/albums/\\[id\\]": ["./node_modules/libraw-wasm/dist/**", "./node_modules/libraw-wasm/package.json"],
    "/api/jobs/process-faces": FACE_FILES,
    "/api/selfie-search": FACE_FILES,
    "/admin/albums/\\[id\\]/people": FACE_FILES,
  },
  outputFileTracingExcludes: {
    "*": ["./node_modules/onnxruntime-node/bin/napi-v6/darwin/**", "./node_modules/onnxruntime-node/bin/napi-v6/win32/**", "./node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  images: {
    // Published media is served same-origin by app/m/[assetId]/[variant]/route.ts, which re-checks
    // consent per request (public-media is a private bucket). Media components render it
    // `unoptimized`, so the optimizer cache is not in the revocation path; if it ever is, its
    // TTL is pinned to the route's max-age (60 s) so it cannot widen the documented window.
    localPatterns: [
      { pathname: "/m/**", search: "" },
      { pathname: "/brand/**", search: "" },
    ],
    remotePatterns: [{ protocol: "https", hostname: "i.ytimg.com", pathname: "/vi/**" }],
    minimumCacheTTL: 60,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // «لاقي صوري» / «شاهد كل صورك»: the front camera, for this site only (same-origin), on these pages only.
      ...["/work/albums/:slug", "/my-photos"].map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" }],
      })),
      {
        source: "/(admin|portal|login|auth)/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // Legacy service-worker kill switch (public/sw.js): browsers must always fetch the current file.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // Studio promo: content-hashed filenames written by scripts/sync-promo.mjs (new file → new URL),
        // so long-lived immutable caching is safe. Range requests are served by the static file server/CDN.
        source: "/promo/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
