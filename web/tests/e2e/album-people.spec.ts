import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import sharp from "sharp";
import { BASE, db, E, hideAlbumViaAdmin, newLoggedIn, overflowPx, refreshAlbumsCache } from "./qa-helpers";

/**
 * People in an album (face grouping reviewed by the studio) and photo downloads. LOCAL ISOLATED STACK ONLY.
 *
 * No real person is used: the album holds six generated pictures (shapes and a number). The real worker therefore
 * finds no face in them, which is itself a scenario (photos without faces stay in «كل الصور»). The groups the studio
 * reviews are then written as rows with an empty vector, exactly what the worker stores minus the vector.
 *   BASE_URL=http://localhost:<port> E2E_DB_CONTAINER=supabase_db_<project> npx playwright test tests/e2e/album-people.spec.ts --project=chromium
 */
test.describe.configure({ mode: "serial" });

const ALBUM = { id: randomUUID(), slug: `qa-people-${Date.now().toString(36)}`, title: "ألبوم اختبار — الأشخاص والتنزيل" };
const PHOTOS = Array.from({ length: 6 }, (_, i) => ({ id: randomUUID(), w: i % 2 ? 1067 : 1600, h: i % 2 ? 1600 : 1067 }));
const A = randomUUID(); // appears in photos 1, 2, 3
const B = randomUUID(); // appears in photos 1 (the group photo) and 4
const NAME_A = "شخص تجريبي أ";
const uploaded: string[] = [];
const peopleUrl = `/admin/albums/${ALBUM.id}/people`;
const publicUrl = `/work/albums/${ALBUM.slug}`;

async function image(w: number, h: number, i: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${i * 55},30%,25%)"/><rect x="${w * 0.3}" y="${h * 0.3}" width="${w * 0.4}" height="${h * 0.2}" fill="#c9a24a"/><text x="50%" y="85%" font-size="${Math.round(h / 8)}" fill="#fff" text-anchor="middle" font-family="sans-serif">${i + 1}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}
async function put(p: string, body: Buffer) {
  const { error } = await db.storage.from("album-media").upload(p, body, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(`upload ${p}: ${error.message}`);
  uploaded.push(p);
}
async function cleanup() {
  await db.from("photo_albums").update({ cover_photo_id: null }).eq("id", ALBUM.id);
  await db.from("album_photos").delete().eq("album_id", ALBUM.id); // faces and scans go with the photos
  await db.from("photo_albums").delete().eq("id", ALBUM.id); // people and download jobs go with the album
  if (uploaded.length) await db.storage.from("album-media").remove(uploaded);
}
const must = async <T extends { error: { message: string } | null }>(q: PromiseLike<T>) => {
  const r = await q;
  if (r.error) throw new Error(r.error.message);
  return r;
};
/** Runs the face worker the way pg_cron does, until nothing is left to analyse. */
async function runWorker(page: Page) {
  for (let i = 0; i < 20; i++) {
    const r = await page.request.post(`${BASE}/api/jobs/process-faces`, { headers: { "x-jobs-secret": E.JOBS_SECRET ?? "" }, data: { reason: "e2e" } });
    expect(r.status(), "the worker accepts the jobs secret").toBe(200);
    const { data } = await db.from("album_face_scans").select("status").eq("album_id", ALBUM.id).in("status", ["pending", "processing"]);
    if (!data?.length) return;
  }
  throw new Error("the face worker did not finish");
}
/** Central directory of a ZIP: its file names. */
function zipNames(file: string): string[] {
  const b = fs.readFileSync(file);
  const end = b.length - 22;
  expect(b.readUInt32LE(end)).toBe(0x06054b50);
  const names: string[] = [];
  let p = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const n = b.readUInt16LE(p + 28);
    names.push(b.subarray(p + 46, p + 46 + n).toString("utf8"));
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return names;
}
const face = (photo: number, index: number, person: string | null) => ({
  album_id: ALBUM.id, photo_id: PHOTOS[photo].id, face_index: index, bx: 0.3 + index * 0.2, by: 0.3, bw: 0.2, bh: 0.2, score: 0.95, size_px: 200 - index * 40, person_id: person,
});

test.beforeAll(async ({ browser }) => {
  test.skip(!E.JOBS_SECRET, "JOBS_SECRET is not set for this stack");
  await cleanup();
  await must(db.from("photo_albums").insert({ id: ALBUM.id, slug: ALBUM.slug, title: ALBUM.title, sort_order: 1, is_published: true }));
  for (const [i, p] of PHOTOS.entries()) {
    const base = `albums/${ALBUM.id}/${p.id}`;
    const full = await image(p.w, p.h, i);
    await put(`${base}/original.jpg`, full);
    await put(`${base}/display.jpg`, await sharp(full).resize({ width: 1200, height: 1200, fit: "inside" }).jpeg().toBuffer());
    await put(`${base}/thumb.jpg`, await sharp(full).resize({ width: 480, height: 480, fit: "inside" }).jpeg().toBuffer());
    await must(db.from("album_photos").insert({
      id: p.id, album_id: ALBUM.id, storage_path_original: `${base}/original.jpg`, variants: { thumb: `${base}/thumb.jpg`, display: `${base}/display.jpg` },
      width: p.w, height: p.h, mime: "image/jpeg", sort_order: i + 1, is_published: true, upload_status: "ready",
    }));
  }
  await refreshAlbumsCache(browser, ALBUM.id);
});
test.afterAll(async ({ browser }) => {
  if (!E.JOBS_SECRET) return;
  await hideAlbumViaAdmin(browser, ALBUM.id);
  await cleanup();
});

test("an album without people looks as before, plus «تحديد الصور»", async ({ page }) => {
  await page.goto(publicUrl);
  await expect(page.locator("[data-album-browser]")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.locator("[data-album-select]")).toBeVisible();
  // a normal click still opens the viewer, which offers the photo for download
  await page.locator("[data-album-browser] img").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // «تنزيل» saves the original, named by its number in the album
  const [shown] = await Promise.all([page.waitForEvent("download"), page.locator("[data-lightbox-download]").click()]);
  expect(shown.suggestedFilename()).toMatch(/^1\.(jpg|png|webp|avif)$/);
  await page.keyboard.press("Escape");
});

test("the worker refuses a call without the secret", async ({ request }) => {
  expect((await request.post(`${BASE}/api/jobs/process-faces`, { data: {} })).status()).toBe(401);
  expect((await request.get(`${BASE}/api/jobs/process-faces`)).status()).toBe(405);
});

test("admin: grouping needs the consent box, then analyses in the background; photos without faces are not a failure", async ({ browser }) => {
  const page = await newLoggedIn(browser, "owner", peopleUrl);
  await expect(page.getByTestId("people-status")).toHaveAttribute("data-status", "off");
  const on = page.getByTestId("people-grouping-on");
  await on.getByRole("button", { name: "فعّل التجميع وابدأ التحليل" }).click(); // the required box stops the browser
  expect((await db.from("photo_albums").select("people_grouping").eq("id", ALBUM.id).single()).data?.people_grouping).toBe(false);
  await page.getByTestId("people-consent").check();
  await on.getByRole("button", { name: "فعّل التجميع وابدأ التحليل" }).click();
  await expect(page.getByTestId("people-progress")).toBeVisible();
  const album = (await db.from("photo_albums").select("people_grouping, people_consent_at, people_public").eq("id", ALBUM.id).single()).data;
  expect(album?.people_grouping).toBe(true);
  expect(album?.people_consent_at).toBeTruthy();
  expect(album?.people_public).toBe(false);
  expect((await db.from("album_face_scans").select("photo_id").eq("album_id", ALBUM.id)).data).toHaveLength(PHOTOS.length);

  await runWorker(page);
  const scans = (await db.from("album_face_scans").select("status, face_count").eq("album_id", ALBUM.id)).data ?? [];
  expect(scans.every((s) => s.status === "done" && s.face_count === 0), JSON.stringify(scans)).toBe(true);
  await page.reload();
  await expect(page.getByTestId("people-status")).toHaveAttribute("data-status", "ready");
  await expect(page.getByTestId("people-progress")).toContainText(`حُلّلت ${PHOTOS.length} من ${PHOTOS.length}`);
  await expect(page.getByText("لا توجد مجموعات")).toBeVisible();
  // running it again changes nothing
  await runWorker(page);
  expect((await db.from("album_face_scans").select("photo_id").eq("album_id", ALBUM.id)).data).toHaveLength(PHOTOS.length);
  await page.context().close();
});

/** A made-up 128-number vector (no real face): one direction plus noise, in the database's storage form. */
function vector(seed: number, noise: number): string {
  let a = 7, b = seed;
  const next = (x: number) => (Math.imul(x, 1664525) + 1013904223) >>> 0;
  const v = Array.from({ length: 128 }, () => {
    a = next(a);
    b = next(b);
    return (a / 2 ** 32 - 0.5) + (b / 2 ** 32 - 0.5) * noise;
  });
  const len = Math.hypot(...v);
  const buf = Buffer.alloc(512);
  v.forEach((x, i) => buf.writeFloatLE(x / len, i * 4));
  return "\\x" + buf.toString("hex");
}

test("worker: free faces become one group, and its cover is a clear face, not the largest unclear one", async ({ browser }) => {
  // one made-up person in four photos: three clear appearances, and a larger one that resembles the others least
  const rows = [
    { ...face(0, 0, null), size_px: 200, embedding: vector(1, 0.25) },
    { ...face(1, 0, null), size_px: 190, embedding: vector(2, 0.25) },
    { ...face(2, 0, null), size_px: 180, embedding: vector(3, 0.25) },
    { ...face(3, 0, null), size_px: 300, embedding: vector(4, 1.1) },
  ];
  const inserted = (await must(db.from("album_faces").insert(rows).select("id, photo_id"))).data as { id: string; photo_id: string }[];
  const unclear = inserted.find((f) => f.photo_id === PHOTOS[3].id)!.id;
  // a photo without seeded faces goes back to the queue, so the worker's run includes this album
  await must(db.from("album_face_scans").update({ status: "pending", attempts: 0 }).eq("photo_id", PHOTOS[5].id));
  const page = await newLoggedIn(browser, "owner", peopleUrl);
  await runWorker(page);

  const people = (await db.from("album_people").select("id, status, cover_face_id").eq("album_id", ALBUM.id)).data ?? [];
  expect(people, "one group").toHaveLength(1);
  expect(people[0].status).toBe("draft");
  const faces = (await db.from("album_faces").select("id, person_id").eq("album_id", ALBUM.id)).data ?? [];
  expect(faces.filter((f) => f.person_id === people[0].id)).toHaveLength(4);
  expect(people[0].cover_face_id, "the worker chose a cover").toBeTruthy();
  expect(people[0].cover_face_id).not.toBe(unclear);
  expect(inserted.map((f) => f.id)).toContain(people[0].cover_face_id);

  // a cover the studio chose is not replaced by a later run
  await must(db.from("album_people").update({ cover_face_id: unclear }).eq("id", people[0].id));
  await must(db.from("album_face_scans").update({ status: "pending", attempts: 0 }).eq("photo_id", PHOTOS[5].id));
  await runWorker(page);
  expect((await db.from("album_people").select("cover_face_id").eq("id", people[0].id).single()).data?.cover_face_id).toBe(unclear);

  await must(db.from("album_faces").delete().eq("album_id", ALBUM.id));
  await must(db.from("album_people").delete().eq("album_id", ALBUM.id));
  await page.context().close();
});

test("admin: review — only published groups reach visitors; a name is optional", async ({ browser }) => {
  await must(db.from("album_people").insert([{ id: A, album_id: ALBUM.id }, { id: B, album_id: ALBUM.id }]));
  await must(db.from("album_faces").insert([face(0, 0, A), face(0, 1, B), face(1, 0, A), face(2, 0, A), face(3, 0, B), face(4, 0, null)]));
  const page = await newLoggedIn(browser, "owner", peopleUrl);
  await expect(page.getByTestId("people-status")).toHaveAttribute("data-status", "review");
  await expect(page.getByTestId("people-group")).toHaveCount(2);
  const a = page.locator(`[data-testid=people-group][data-person-id="${A}"]`);
  await expect(a.getByTestId("people-group-count")).toHaveText(/3/);
  // turning the public view on is refused while nobody is published
  await page.getByTestId("people-public-toggle").getByRole("button").click();
  await expect(page.getByTestId("people-public-toggle").getByTestId("action-msg")).toHaveAttribute("data-ok", "0");

  await a.getByTestId("person-name").fill(NAME_A);
  await a.getByTestId("person-name-form").getByRole("button", { name: "حفظ الاسم" }).click();
  await expect(a.getByTestId("person-name-form").getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  await a.getByTestId("person-publish").getByRole("button").click();
  await expect(page.locator(`[data-testid=people-group][data-person-id="${A}"]`)).toHaveAttribute("data-status", "published");
  await expect(page.locator(`[data-testid=people-group][data-person-id="${B}"]`)).toHaveAttribute("data-status", "draft");

  // published but the view is still off: visitors see no tab
  const visitor = await browser.newPage();
  await visitor.goto(publicUrl);
  await expect(visitor.locator("[data-album-browser]")).toBeVisible();
  await expect(visitor.getByRole("tab")).toHaveCount(0);

  await page.getByTestId("people-public-toggle").getByRole("button").click();
  await expect(page.getByTestId("people-public-toggle").getByTestId("action-msg")).toHaveAttribute("data-ok", "1");
  await visitor.reload();
  await expect(visitor.getByRole("tab")).toHaveCount(3);
  // «لاقي صوري» is the third tab; ?selfie=1 (the live-upload QR code) opens it
  await visitor.locator("[data-album-tab=selfie]").click();
  await expect(visitor.locator("[data-selfie-inline] [data-selfie-consent]")).toBeVisible();
  await visitor.goto(`${publicUrl}?selfie=1`);
  await expect(visitor.locator("[data-album-tab=selfie]")).toHaveAttribute("aria-selected", "true");
  await visitor.locator("[data-album-tab=people]").click();
  await expect(visitor.locator("[data-album-person-card]")).toHaveCount(1); // the unnamed draft is not shown
  await expect(visitor.locator(`[data-album-person-card="${A}"]`)).toContainText(NAME_A);
  // nothing about faces reaches the page except the cover's box
  const html = await visitor.content();
  expect(html).not.toContain(B);
  expect(html).not.toMatch(/embedding/i);

  // «انشر كل المجموعات»: the group without a name is shown by its picture and photo count only
  await page.getByTestId("people-publish-all").getByRole("button").click();
  await expect(page.locator(`[data-testid=people-group][data-person-id="${B}"]`)).toHaveAttribute("data-status", "published");
  await visitor.reload();
  await visitor.locator("[data-album-tab=people]").click();
  await expect(visitor.locator("[data-album-person-card]")).toHaveCount(2);
  await expect(visitor.locator(`[data-album-person-card="${B}"]`)).toHaveAttribute("aria-label", /شخص بلا اسم/);
  await visitor.locator(`[data-album-person-card="${B}"]`).click();
  await expect(visitor.locator("[data-album-person] h3")).toHaveText("صور هذا الشخص");
  await visitor.close();
  await page.context().close();
});

test("visitor: a person's photos, selection and downloads (one photo, ZIP of a group, hidden photo dropped)", async ({ page }) => {
  await page.goto(`${publicUrl}?view=people`);
  await page.locator(`[data-album-person-card="${A}"]`).click();
  await expect(page).toHaveURL(new RegExp(`person=${A}`));
  await expect(page.locator("[data-album-person] h3")).toHaveText(`صور ${NAME_A}`);
  const tiles = page.locator("[data-album-browser] [role=tabpanel] button[aria-pressed]");
  await page.locator("[data-album-select]").click();
  await expect(tiles).toHaveCount(3);
  await expect(page.locator("[data-selection-download]")).toBeDisabled();
  expect(await overflowPx(page)).toBe(0);

  await tiles.first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // selecting does not open the viewer
  await expect(page.locator("[data-selection-count]")).toHaveText("صورة واحدة محددة");
  const [one] = await Promise.all([page.waitForEvent("download"), page.locator("[data-selection-download]").click()]);
  expect(one.suggestedFilename()).toMatch(/^1\.(jpg|png|webp|avif)$/);

  await page.locator("[data-select-all]").check();
  await expect(page.locator("[data-selection-count]")).toHaveText("3 صور محددة");
  const [zip] = await Promise.all([page.waitForEvent("download"), page.locator("[data-selection-download]").click()]);
  expect(zip.suggestedFilename()).toBe(`sultan-records-${ALBUM.slug}.zip`);
  await expect(page.locator("[data-download-done]")).toBeVisible({ timeout: 30_000 });
  const names = zipNames((await zip.path())!);
  expect(names).toEqual([1, 2, 3].map((n) => `sultan-records-${ALBUM.slug}-000${n}.jpg`));

  await page.locator("[data-selection-clear]").click();
  await expect(page.locator("[data-selection-download]")).toBeDisabled();
  await page.locator("[data-album-person-back]").click();
  await expect(page.locator("[data-album-people]")).toBeVisible();

  // the API on its own: ids of another album and unknown ids are dropped; an unknown album gives 404
  const bad = await page.request.post(`${BASE}/api/album-download`, { headers: { origin: BASE }, data: { album: "no-such-album-xyz", ids: [PHOTOS[0].id, PHOTOS[1].id] } });
  expect(bad.status()).toBe(404);
  const some = await page.request.post(`${BASE}/api/album-download`, { headers: { origin: BASE }, data: { album: ALBUM.slug, ids: [PHOTOS[4].id, PHOTOS[5].id, randomUUID()] } });
  expect(some.status()).toBe(200);
  const job = (await some.json()) as { id: string; total: number };
  expect(job.total).toBe(2);
  // a photo hidden after the job was created is not delivered, and the archive says so
  await must(db.from("album_photos").update({ is_published: false }).eq("id", PHOTOS[5].id));
  const part = await page.request.get(`${BASE}/api/album-download/${job.id}/part`);
  expect(part.status()).toBe(200);
  const tmp = test.info().outputPath("part.zip");
  fs.writeFileSync(tmp, await part.body());
  expect(zipNames(tmp)).toEqual([`sultan-records-${ALBUM.slug}-0005.jpg`, "missing-photos.txt"]);
  expect(((await (await page.request.get(`${BASE}/api/album-download/${job.id}`)).json()) as { status: string; skipped: number })).toMatchObject({ status: "done", skipped: 1 });
  expect((await page.request.get(`${BASE}/api/album-download/${job.id}/part`)).status()).toBe(409);
  await must(db.from("album_photos").update({ is_published: true }).eq("id", PHOTOS[5].id));
});

test("admin: fix a wrong group — move a photo to a new person, merge, hide, delete the recognition data", async ({ browser }) => {
  const page = await newLoggedIn(browser, "owner", `${peopleUrl}?person=${A}`);
  await expect(page.getByTestId("person-photo")).toHaveCount(3);
  // split: photo 3 is somebody else
  await page.locator(`[data-testid=person-photo][data-photo-id="${PHOTOS[2].id}"] input[type=checkbox]`).check();
  await page.getByTestId("person-move-target").selectOption("new");
  await page.getByTestId("person-move").click();
  await expect(page.getByTestId("person-photos-msg")).toHaveAttribute("data-ok", "true");
  await expect(page.getByTestId("person-photo")).toHaveCount(2);
  expect((await db.from("album_people").select("id").eq("album_id", ALBUM.id)).data).toHaveLength(3);
  const moved = (await db.from("album_faces").select("person_id, assigned_by").eq("photo_id", PHOTOS[2].id).single()).data;
  expect(moved?.assigned_by).toBe("admin");
  expect(moved?.person_id).not.toBe(A);

  // merge B into A: the group photo keeps one appearance of A
  await page.goto(peopleUrl);
  const b = page.locator(`[data-testid=people-group][data-person-id="${B}"]`);
  await b.getByTestId("person-merge-target").selectOption(A);
  await b.getByTestId("person-merge").getByRole("button", { name: "ادمج", exact: true }).click();
  await page.locator("dialog[open] [data-testid=confirm-yes]").click(); // every group carries its own dialog
  await expect(page.locator(`[data-testid=people-group][data-person-id="${B}"]`)).toHaveCount(0);
  await expect(page.locator(`[data-testid=people-group][data-person-id="${A}"]`).getByTestId("people-group-count")).toHaveText(/3/);
  expect((await db.from("album_faces").select("id").eq("person_id", A)).data).toHaveLength(3); // photos 1, 2, 4

  // hide A: visitors lose the tab at once
  const a = page.locator(`[data-testid=people-group][data-person-id="${A}"]`);
  await a.getByTestId("person-hide").getByRole("button").click();
  await expect(a).toHaveAttribute("data-status", "hidden");
  const visitor = await browser.newPage();
  await visitor.goto(publicUrl);
  await expect(visitor.locator("[data-album-browser]")).toBeVisible();
  await expect(visitor.getByRole("tab")).toHaveCount(0);
  await visitor.close();

  // delete everything
  await page.getByTestId("people-purge-all").getByRole("button", { name: "احذف كل شيء" }).click();
  await page.locator("dialog[open] [data-testid=confirm-yes]").click(); // every group carries its own dialog
  await expect(page.getByTestId("people-status")).toHaveAttribute("data-status", "off");
  for (const table of ["album_faces", "album_people", "album_face_scans"]) {
    expect((await db.from(table).select("album_id").eq("album_id", ALBUM.id)).data, table).toHaveLength(0);
  }
  await page.context().close();
});

test("an unpublished album gives no page, no people and no download", async ({ browser, page }) => {
  await hideAlbumViaAdmin(browser, ALBUM.id);
  expect((await page.goto(publicUrl))?.status()).toBe(404);
  const r = await page.request.post(`${BASE}/api/album-download`, { headers: { origin: BASE }, data: { album: ALBUM.slug, ids: [PHOTOS[0].id, PHOTOS[1].id] } });
  expect(r.status()).toBe(404);
});

test("owner: the automatic switch makes a new album group and show its people by itself", async ({ browser }) => {
  const auto = randomUUID();
  const page = await newLoggedIn(browser, "owner", "/admin/settings");
  const box = page.locator("input[name=album_people_auto]");
  try {
    await expect(box).not.toBeChecked();
    await box.check();
    await page.getByRole("button", { name: "حفظ الإعدادات" }).click();
    await page.locator("dialog[open] [data-testid=confirm-yes]").click();
    await expect.poll(async () => (await db.from("app_settings").select("album_people_auto").eq("id", 1).single()).data?.album_people_auto).toBe(true);
    await must(db.from("photo_albums").insert({ id: auto, slug: `qa-people-auto-${Date.now().toString(36)}`, title: "ألبوم اختبار — تلقائي", sort_order: 1 }));
    const a = (await db.from("photo_albums").select("people_grouping, people_public, people_consent_at").eq("id", auto).single()).data;
    expect(a?.people_grouping).toBe(true);
    expect(a?.people_public).toBe(true);
    expect(a?.people_consent_at).toBeTruthy();
  } finally {
    await db.from("photo_albums").delete().eq("id", auto);
    await db.from("app_settings").update({ album_people_auto: false }).eq("id", 1);
    await page.context().close();
  }
});
