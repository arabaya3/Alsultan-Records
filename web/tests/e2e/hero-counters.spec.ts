import { expect, test, type Browser } from "@playwright/test";
import { BASE, db, newLoggedIn, refreshAlbumsCache, refreshPublicCache, skipSiteIntro, publishHomeDraft } from "./qa-helpers";

/**
 * Hero counters (migration 0042): shown = owner's starting number + (public items now − public items when it was set).
 * LOCAL STACK ONLY: writes business_settings, one temporary video and photo flags with the secret key; restores all.
 *   BASE_URL=http://localhost:4100 npx playwright test hero-counters --project=chromium
 * The page reads the counts from a cache expired by admin saves (refreshPublicCache saves «الواجهة», which expires the
 * videos tag; refreshAlbumsCache re-saves an album) — exactly what the owner's own publish/hide/delete does.
 */
test.describe.configure({ mode: "serial", timeout: 300_000 });

const COLS = "hero_stat_photos, hero_stat_videos, hero_stat_events, hero_stat_photos_since, hero_stat_videos_since";
const VID = { youtube_id: "qaCount0001", source_url: "https://www.youtube.com/watch?v=qaCount0001", title: "فيديو اختبار العداد", category: "wedding" };
let before: Record<string, number | null>;

async function counts() {
  const { data, error } = await db.rpc("hero_media_counts");
  expect(error).toBeNull();
  const r = (data as { photos: number; videos: number }[])[0];
  return { photos: Number(r.photos), videos: Number(r.videos) };
}
async function shown(browser: Browser, width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await skipSiteIntro(ctx);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`);
  const read = async (k: string) => (await p.locator(`[data-hero-stat='${k}'] [data-hero-stat-value]`).innerText()).trim();
  const out = { photos: await read("photos"), videos: await read("videos") };
  await ctx.close();
  return out;
}

test.beforeAll(async ({ browser }) => {
  before = (await db.from("business_settings").select(COLS).eq("id", 1).single()).data as Record<string, number | null>;
  await db.from("showcase_videos").delete().eq("youtube_id", VID.youtube_id);
  const c = await counts();
  // Starting numbers as the migration sets them; the baseline is what is public right now.
  await db.from("business_settings").update({ hero_stat_photos: 12500, hero_stat_videos: 4600, hero_stat_photos_since: c.photos, hero_stat_videos_since: c.videos }).eq("id", 1);
  await refreshPublicCache(browser);
});
test.afterAll(async ({ browser }) => {
  await db.from("showcase_videos").delete().eq("youtube_id", VID.youtube_id);
  await db.from("business_settings").update(before).eq("id", 1);
  await refreshPublicCache(browser);
});

test("HC1: the hero starts at 12,500+ photos and 4,600+ videos (Western digits), photos first in RTL", async ({ browser }) => {
  await expect.poll(() => shown(browser), { timeout: 30_000 }).toEqual({ photos: "12,500+", videos: "4,600+" });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await skipSiteIntro(ctx);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`);
  await expect(p.locator("[data-hero-stat='photos']")).toContainText("صورة وثقناها");
  await expect(p.locator("[data-hero-stat='videos']")).toContainText("فيديو من مناسباتكم");
  await expect(p.locator("[data-hero-stat]")).toHaveCount(2); // the design shows photos and videos only
  const x = async (k: string) => (await p.locator(`[data-hero-stat='${k}']`).boundingBox())!.x;
  expect(await x("photos")).toBeGreaterThan(await x("videos")); // RTL: photos on the right
  await expect(p.locator("[data-hero-stat='photos'] [data-hero-stat-value]")).toHaveAttribute("dir", "ltr");
  await ctx.close();
});

test("HC2: a newly published video adds one; hiding it or deleting it brings the number back; a draft never counts", async ({ browser }) => {
  const { data, error } = await db.from("showcase_videos").insert({ ...VID, is_published: true }).select("id").single();
  expect(error).toBeNull();
  await refreshPublicCache(browser);
  await expect.poll(async () => (await shown(browser)).videos, { timeout: 30_000 }).toBe("4,601+");

  await db.from("showcase_videos").update({ is_published: false }).eq("id", data!.id); // hidden = a draft again
  await refreshPublicCache(browser);
  await expect.poll(async () => (await shown(browser)).videos, { timeout: 30_000 }).toBe("4,600+");

  await db.from("showcase_videos").update({ is_published: true }).eq("id", data!.id);
  await refreshPublicCache(browser);
  await expect.poll(async () => (await shown(browser)).videos, { timeout: 30_000 }).toBe("4,601+");
  await db.from("showcase_videos").delete().eq("id", data!.id);
  await refreshPublicCache(browser);
  await expect.poll(async () => (await shown(browser)).videos, { timeout: 30_000 }).toBe("4,600+");
});

test("HC3: photos: a photo published after the start adds one and hiding it takes it away; the same original twice counts once", async ({ browser }) => {
  // Two published photos of one public album.
  const all = ((await db.from("album_photos").select("id, album_id, sha256").eq("is_published", true).eq("upload_status", "ready").is("deleted_at", null).limit(2000)).data ?? []) as { id: string; album_id: string; sha256: string | null }[];
  // Photos whose original is not also in another row (seeded albums may share files), so each one is one count.
  const uses = new Map<string, number>();
  for (const r of all) if (r.sha256) uses.set(r.sha256, (uses.get(r.sha256) ?? 0) + 1);
  const pub = new Set((((await db.from("photo_albums").select("id").eq("is_published", true).is("archived_at", null).is("deleted_at", null)).data ?? []) as { id: string }[]).map((x) => x.id));
  const rows = all.filter((r) => pub.has(r.album_id) && (!r.sha256 || uses.get(r.sha256) === 1));
  const album = rows[0]?.album_id;
  const pair = rows.filter((r) => r.album_id === album).slice(0, 2);
  test.skip(pair.length < 2, "needs a published album with two photos");
  const c0 = await counts();
  // Pretend one of the current photos was published after the start: baseline one lower.
  await db.from("business_settings").update({ hero_stat_photos_since: c0.photos - 1 }).eq("id", 1);
  await refreshAlbumsCache(browser, album);
  await expect.poll(async () => (await shown(browser)).photos, { timeout: 30_000 }).toBe("12,501+");
  try {
    await db.from("album_photos").update({ is_published: false }).eq("id", pair[0].id);
    await refreshAlbumsCache(browser, album);
    await expect.poll(async () => (await shown(browser)).photos, { timeout: 30_000 }).toBe("12,500+");
    expect((await counts()).photos).toBe(c0.photos - 1);
  } finally {
    await db.from("album_photos").update({ is_published: true }).eq("id", pair[0].id);
  }
  // Duplicates: the same original file (sha256) in two albums is one photo (one album never holds a file twice).
  const other = rows.find((r) => r.album_id !== album);
  if (other) {
    try {
      const { error } = await db.from("album_photos").update({ sha256: pair[0].sha256 ?? "a".repeat(64) }).eq("id", other.id);
      expect(error).toBeNull();
      expect((await counts()).photos).toBe(c0.photos - 1);
    } finally {
      await db.from("album_photos").update({ sha256: other.sha256 }).eq("id", other.id);
    }
  }
  expect((await counts()).photos).toBe(c0.photos);
  await db.from("business_settings").update({ hero_stat_photos_since: c0.photos }).eq("id", 1);
  // A settings row written with the secret key: the business tag needs an admin save too (the home is fully cached).
  await refreshPublicCache(browser);
  await expect.poll(async () => (await shown(browser)).photos, { timeout: 30_000 }).toBe("12,500+");
});

test("HC4: the owner changes a starting number in «الواجهة»: it starts from what is public at that moment", async ({ browser }) => {
  const page = await newLoggedIn(browser, "admin", "/admin/content/home");
  await page.goto(`${BASE}/admin/content/home`, { waitUntil: "networkidle" });
  const form = page.getByTestId("home-form");
  await expect(form.getByTestId("hero-stat-events")).toBeDisabled(); // not in the design: visibly disabled, kept as saved
  await form.getByTestId("hero-stat-photos").fill("13000");
  await form.getByRole("button", { name: "حفظ التغييرات" }).click();
  await expect(form.getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  await publishHomeDraft(page);
  await page.context().close();
  const row = (await db.from("business_settings").select(COLS).eq("id", 1).single()).data!;
  expect(row.hero_stat_photos).toBe(13000);
  expect(row.hero_stat_photos_since).toBe((await counts()).photos);
  expect(row.hero_stat_videos).toBe(4600); // unchanged number keeps its baseline
  expect(row.hero_stat_events).toBe(before.hero_stat_events);
  await expect.poll(async () => (await shown(browser)).photos, { timeout: 30_000 }).toBe("13,000+");
});

test("HC5: the counts are not computed per visitor (cached, refreshed by admin saves)", async ({ browser }) => {
  // A direct database write without an admin save does not reach the page: the cached count is served. Wait out the
  // admin save's second expiry (expireAgainAfterSettling, 5 s) and warm the cache first.
  await new Promise((r) => setTimeout(r, 8_000));
  const warm = (await shown(browser)).videos;
  const { data } = await db.from("showcase_videos").insert({ ...VID, is_published: true }).select("id").single();
  try {
    await new Promise((r) => setTimeout(r, 2_000));
    expect((await shown(browser)).videos).toBe(warm);
  } finally {
    await db.from("showcase_videos").delete().eq("id", data!.id);
  }
});
