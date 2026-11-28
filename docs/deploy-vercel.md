# Vercel deployment

> **Current state (2026-11-28):** production database is Supabase `yoaezarzpcpygsacinkr`. Deploy with `npx vercel deploy --prod` from the repository root of an up-to-date `master` checkout (the project's Root Directory is `web`). After a `vercel rollback`, new deploys are not aliased to the domain until one is promoted: `npx vercel promote <deployment-url>`.

## Live (2026-10-16, approved by the owner)

| Item | Value |
|---|---|
| URL | https://sultan-records.vercel.app |
| Vercel account / project | `maithaloun-sooq` (Hobby) / `sultan-records` (`prj_ZX0Ny5Bna9cRqhKPxWMCUyyD2kgy`) — new, dedicated; no other project touched |
| Production deployment | `dpl_8ZL7e5AxVHKp9moBMN6ACDaiM8L7` from commit `ed66278` (branch `rebuild/nextjs`), CLI deploy |
| Previous production deployments | `dpl_FZLTagWE5kYVep4fJUPPsMRgqCvF` (commit `df45817`), `sultan-records-fru1evgiz…` (commit `6c8cfda`) |
| Settings | Root Directory `web`, Next.js, `npm ci`, Node 22.x, functions region `fra1`, pinned in `web/vercel.json` next to production Supabase `yoaezarzpcpygsacinkr` (eu-central-1). It was `sin1` for the previous ap-southeast-1 project until 2026-11-28, Vercel Authentication on Preview only (production is public) |
| Runtime env (Production) | NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY (sensitive), IP_HASH_SECRET (sensitive), NEXT_PUBLIC_SITE_URL. **Not** uploaded: SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD, owner credentials (`.vercelignore` uploads only `web/` minus env files, .cache, local data) |
| Supabase Auth | site_url = https://sultan-records.vercel.app; redirect allow-list has its /auth/callback and /auth/reset (localhost test entries kept) |
| Plan note | Vercel Hobby is for non-commercial use; the owner chose Hobby knowingly. Upgrade to Pro if Vercel requires it. |

Issue found and fixed during deployment: Vercel's CDN honoured `s-maxage=60` on `/m/…` media, so a withdrawn image stayed public for up to 60 s for everyone. The route now sends `private, max-age=60` + `CDN-Cache-Control: no-store` + `Vercel-CDN-Cache-Control: no-store`; verified on the live URL: the same URL returns 404 `no-store` immediately after withdrawal (only a browser that already loaded the image may reuse its own copy ≤60 s).

## Deploying with provenance (2026-11-28)

Earlier production deployments were CLI uploads without git metadata (the Vercel API shows an empty `meta`), so the live commit could not be proven, and whatever was on the operator's disk was uploaded. From now on:

- **Each production deploy needs the owner's approval.** Then run `node web/scripts/deploy-prod.mjs` from a checkout of `master`. It refuses on another branch, with uncommitted or untracked files, or when `HEAD` is not `origin/master` (so CI ran on exactly this commit). It prints the command. `--go` deploys with `--meta gitCommitSha=<sha> --meta gitCommitRef=master`.
- **Which commit is live:** `npx vercel inspect <production-url>`, or the deployment's metadata in the dashboard.
- **Better still (owner setting, not changed here):** connect the Vercel project to the GitHub repository with production branch `master`, so every production deploy is built from a pushed commit.
- **Errors:** every server error is one redacted JSON line in Vercel → Logs (filter `"source":"next"`, or the digest shown on an error page). See `web/src/instrumentation.ts`. No third-party service and no new dependency.

## Rollback

- **Instant:** Vercel dashboard → sultan-records → Deployments → pick an earlier production deployment → "Promote to Production" (or `npx vercel rollback <deployment-url>` / `npx vercel promote <deployment-url>` from the repo root). No rebuild, no DB change.
- **Take the site offline:** Project → Settings → Deployment Protection → enable Vercel Authentication for all deployments, or remove the `sultan-records.vercel.app` alias.
- **Code:** `git revert` on `master`, then `node web/scripts/deploy-prod.mjs --go` (with the owner's approval).
- Database changes are not tied to deploys (forward-only migrations; restore procedure in `docs/backup-restore.md`).
- The old site and old Supabase project were never changed.

## Original preparation notes

## Project settings

| Setting | Value |
|---|---|
| Git repository / branch | this repo, branch `rebuild/nextjs` (Production branch can be set to it, or merge to `main` first) |
| Root Directory | `web` |
| Framework preset | Next.js (auto-detected; `next build`) |
| Node.js | 22.x |
| Install command | `npm ci` (lockfile committed) |
| Plan | Hobby (free) is enough for this scope: no paid add-ons, no Vercel Blob/KV, videos stay on YouTube |

## Environment variables (Production + Preview)

Set in Vercel → Project → Settings → Environment Variables. Copy values from `web/.env.staging.app.local` on the operator's machine — never paste them into chat, issues or commits. Mark the secret ones **Sensitive**.

| Name | Exposure | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | `https://yoaezarzpcpygsacinkr.supabase.co` (production since 2026-11-15; previously `dyuixzxmmeiypvawzmty`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | publishable key (safe in the browser; RLS protects data) |
| `SUPABASE_SECRET_KEY` | **Sensitive**, server only | used only by audited server paths (signed URLs, admin storage cleanup) |
| `NEXT_PUBLIC_SITE_URL` | public | the final `https://` origin (canonical URLs, sitemap). Use the Vercel preview URL until a domain is attached |
| `IP_HASH_SECRET` | **Sensitive** | 32+ random chars (required in production) |
| `CLIENT_IP_HEADER` | optional | leave empty on Vercel: Vercel overwrites `X-Forwarded-For` to prevent spoofing |

Not needed for the approved scope: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (public forms are not rendered; booking is via WhatsApp), SMTP (admin-only login with password + TOTP).

`NEXT_PUBLIC_*` values are compiled into the client bundle at build time, so changing them requires a redeploy.

## After the first deployment (before announcing)

1. Add the deployed origin to Supabase Auth so admin login/redirects work:
   `cd web && STAGING_SITE_URL=https://<your-domain> node scripts/staging-apply.mjs --apply --only auth-config`
   (adds `<origin>/auth/callback` and `/auth/reset` to the redirect allow-list and sets `site_url`; keeps existing entries).
2. Verify on the deployed URL: `/` shows the promo and works; a video plays in the dialog; WhatsApp buttons open `wa.me/970598677477`; `/admin` redirects to `/login`; owner login → TOTP → `/admin`; `/portal`, `/track`, `/book` form are not reachable from navigation.
3. Run the bundle secret scan against the Vercel build output if downloaded, or rely on the identical local build check (`node scripts/check-bundle-secrets.mjs .env.staging.app.local`).
4. Protect Preview deployments (Vercel Deployment Protection) so previews of unfinished branches aren't public.
5. Only then point a domain at Vercel. The existing site stays where it is until the owner decides to switch DNS.

## Rollback

Vercel keeps every deployment; "Promote" an earlier deployment or remove the domain. No database change is tied to a Vercel deploy.
