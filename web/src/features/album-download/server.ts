import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicClient } from "@/features/public-content/client";
import { clientIp, getFormRpcClient, hashIp } from "@/features/bookings/public/server";
import { readPublishedPhoto } from "./source";
import { ZipWriter, downloadLabel, partFileName, photoFileName } from "./zip-stream";

/**
 * ZIP downloads of published album photos (migration 0050, table album_download_jobs).
 *
 *   POST /api/album-download            { album: slug, ids: [...] } → { id, total }   (rate limited per visitor)
 *   GET  /api/album-download/<id>       → { status, total, sent, part, skipped }      (progress, polled by the page)
 *   GET  /api/album-download/<id>/part  → the next part as a ZIP, streamed to the browser's own download
 *
 * Why parts: a function runs for 60 s at most. A part stops taking new photos after PART_BUDGET_MS and ends as a
 * complete, valid ZIP; the page then asks for the next part, which continues where this one stopped. A fast
 * connection gets a whole album in one or two files, a slow one in more — never a broken archive, and nothing is
 * assembled in the browser's memory or stored on our side.
 *
 * Permissions: the job only ever holds photos a visitor could see when it was created (checked in the database),
 * and every photo is checked again when it is streamed (readPublishedPhoto). The original is delivered (display copy only where the original cannot be served).
 */
export const PART_BUDGET_MS = 40_000;
/** A part that has been "streaming" this long was cut off (function limit is 60 s). */
export const STALE_STREAM_MS = 75_000;
export const MAX_SELECTION = 5000;

type Untyped = SupabaseClient;
type Job = {
  id: string; photo_ids: string[]; positions: number[]; label: string; next_index: number; sent: number; part: number;
  skipped: number; status: "ready" | "streaming" | "done" | "failed"; stream_started_at: string | null; expires_at: string;
};
const JOB_COLS = "id, photo_ids, positions, label, next_index, sent, part, skipped, status, stream_started_at, expires_at";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

async function service(): Promise<Untyped | null> {
  return (await getFormRpcClient()) as unknown as Untyped | null;
}

export type StartResult = { ok: true; id: string; total: number } | { ok: false; reason: "unavailable" | "rate_limited" | "nothing" };

/** Creates a job from the visitor's selection. Ids that are not visible photos of that album are dropped in the
 *  database; an album that is not public gives "nothing". */
export async function startDownload(slug: string, ids: string[]): Promise<StartResult> {
  const sb = await service();
  if (!sb) return { ok: false, reason: "unavailable" };
  let ipHash: string;
  try {
    ipHash = hashIp(await clientIp());
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const { data, error } = await sb.rpc("album_download_start", { p_album_slug: slug, p_ids: ids, p_label: downloadLabel(slug), p_ip_hash: ipHash });
  if (error) {
    if (error.hint === "rate_limited" || /rate limited/i.test(error.message)) return { ok: false, reason: "rate_limited" };
    return { ok: false, reason: "unavailable" };
  }
  const row = (data as { job_id: string; total: number }[] | null)?.[0];
  if (!row?.job_id || !row.total) return { ok: false, reason: "nothing" };
  return { ok: true, id: row.job_id, total: row.total };
}

export type DownloadStatus = { status: "ready" | "streaming" | "done" | "failed"; total: number; sent: number; part: number; skipped: number };

function publicStatus(job: Job, now = Date.now()): DownloadStatus {
  const stale = job.status === "streaming" && job.stream_started_at && now - Date.parse(job.stream_started_at) > STALE_STREAM_MS;
  return {
    status: stale ? "failed" : job.status,
    total: job.photo_ids.length,
    sent: job.status === "streaming" && !stale ? Math.max(job.next_index, job.sent) : job.next_index,
    part: job.part,
    skipped: job.skipped,
  };
}

async function loadJob(sb: Untyped, id: string): Promise<Job | null> {
  const { data } = await sb.from("album_download_jobs").select(JOB_COLS).eq("id", id).gt("expires_at", new Date().toISOString()).maybeSingle();
  return (data as Job | null) ?? null;
}

export async function downloadStatus(id: string): Promise<DownloadStatus | null> {
  const sb = await service();
  if (!sb) return null;
  const job = await loadJob(sb, id);
  return job ? publicStatus(job) : null;
}

/** Takes the next part: one stream per job at a time (a second request, e.g. a double click, gets null). A part
 *  that was cut off is released after STALE_STREAM_MS. */
async function claimPart(sb: Untyped, id: string): Promise<Job | null> {
  const job = await loadJob(sb, id);
  if (!job || job.status === "done") return null;
  const staleBefore = new Date(Date.now() - STALE_STREAM_MS).toISOString();
  const { data } = await sb
    .from("album_download_jobs")
    .update({ status: "streaming", stream_started_at: new Date().toISOString(), part: job.part + 1, sent: job.next_index })
    .eq("id", id)
    .eq("part", job.part)
    .eq("next_index", job.next_index)
    .or(`status.in.(ready,failed),and(status.eq.streaming,stream_started_at.lt."${staleBefore}")`)
    .select(JOB_COLS);
  return ((data as Job[] | null) ?? [])[0] ?? null;
}

const NOTE = (n: number) => `تعذّر تنزيل ${n} صورة: لم تعد منشورة أو تعذّر الوصول إليها الآن.\n`;

/** The next part of a job as a streamed ZIP response, or null when there is none to give (unknown / expired job,
 *  finished, or another stream is running). */
export async function partResponse(id: string, opts: { budgetMs?: number } = {}): Promise<Response | null> {
  const sb = await service();
  const publicClient = getPublicClient();
  if (!sb || !publicClient) return null;
  const anon: SupabaseClient = publicClient;
  const claimed = await claimPart(sb, id);
  if (!claimed) return null;
  const job: Job = claimed;

  const started = Date.now();
  const budget = opts.budgetMs ?? PART_BUDGET_MS;
  const total = job.photo_ids.length;
  const startIndex = job.next_index;
  const abort = new AbortController();
  const zip = new ZipWriter();
  let index = startIndex;
  let skipped = 0;
  let settled = false;
  const save = (patch: Record<string, unknown>) => sb.from("album_download_jobs").update(patch).eq("id", id).eq("part", job.part).eq("status", "streaming");

  async function settle(ok: boolean) {
    if (settled) return;
    settled = true;
    try {
      if (ok) {
        await save({ next_index: index, sent: index, skipped: job.skipped + skipped, status: index >= total ? "done" : "ready" });
      } else {
        // the part did not arrive whole: the next attempt sends it again from its first photo
        await save({ sent: startIndex, status: "failed" });
      }
    } catch {
      /* the status endpoint treats a stuck stream as failed after STALE_STREAM_MS */
    }
  }

  async function* produce(): AsyncGenerator<Uint8Array> {
    while (index < total) {
      if (zip.count > 0 && Date.now() - started > budget) break;
      const photoId = job.photo_ids[index];
      const got = await readPublishedPhoto(anon, photoId, abort.signal);
      if (!got) skipped++;
      else {
        if (zip.count > 0 && !zip.canAdd(got.data.length)) break;
        yield zip.add(photoFileName(job.label, job.positions[index], got.contentType), got.data);
      }
      index++;
      if ((index - startIndex) % 10 === 0) void save({ sent: index }).then(() => undefined, () => undefined);
    }
    if (skipped) yield zip.add("missing-photos.txt", new TextEncoder().encode(NOTE(skipped)));
    yield zip.finish();
  }

  const gen = produce();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await gen.next();
        if (done) {
          await settle(true);
          controller.close();
        } else controller.enqueue(value);
      } catch (e) {
        await settle(false);
        controller.error(e);
      }
    },
    async cancel() {
      abort.abort();
      await settle(false);
      await gen.return(undefined).catch(() => undefined);
    },
  });

  const name = partFileName(job.label, job.part);
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "CDN-Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
