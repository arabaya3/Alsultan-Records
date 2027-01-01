#!/usr/bin/env node
/**
 * Live-upload watcher (docs/ops/live-upload.md). A tiny loop for its own container next to the app: every few seconds
 * it asks the app to read the camera inbox (POST /api/jobs/live-ingest). All file checks, storage and processing
 * happen in the app, with the same code as admin uploads; this script holds no storage or database keys.
 *   env: LIVE_INGEST_URL (e.g. http://app:3000/api/jobs/live-ingest), JOBS_SECRET, LIVE_INGEST_EVERY_MS (default 2000)
 * Never prints the secret. Exits on SIGTERM.
 */
const url = process.env.LIVE_INGEST_URL;
const secret = process.env.JOBS_SECRET;
const every = Math.max(2000, Number(process.env.LIVE_INGEST_EVERY_MS) || 2000);
if (!url || !secret || secret.length < 16) {
  console.error("live-ingest-watch: LIVE_INGEST_URL and JOBS_SECRET (16+ chars) are required");
  process.exit(2);
}

let stop = false;
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => (stop = true));

while (!stop) {
  const t = Date.now();
  try {
    const r = await fetch(url, { method: "POST", headers: { "x-jobs-secret": secret }, signal: AbortSignal.timeout(65_000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) console.warn(`live-ingest: HTTP ${r.status} ${j.error ?? ""}`);
    else if (j.added || j.rejected || j.duplicates) console.info(`live-ingest: added ${j.added}, duplicates ${j.duplicates}, rejected ${j.rejected}, ready ${j.ready}, waiting ${j.waiting}`);
  } catch (e) {
    console.warn(`live-ingest: ${e?.name === "TimeoutError" ? "timeout" : "app unreachable"}`);
  }
  await new Promise((r) => setTimeout(r, Math.max(0, every - (Date.now() - t))));
}
