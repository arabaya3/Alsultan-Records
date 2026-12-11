# People in an album, and photo downloads

Two linked features of the public photo albums (migration `0050`):

1. **«الأشخاص»** — after the studio uploads an album, the faces in its photos are grouped per person in the background. The studio reviews the groups, types the names and publishes them; visitors then get a «الأشخاص» view next to «كل الصور».
2. **«تحديد الصور»** — visitors select photos and download one photo, or several as a ZIP.

Both are off until the studio turns them on for an album: grouping needs a consent attestation, and the visitor view needs at least one published person (a name is optional since migration 0051).

**Automatic mode (owner's decision, 2026-12-10).** Settings → «تجميع صور الأشخاص ونشرها تلقائياً في الألبومات الجديدة» (owner only, off by default, `app_settings.album_people_auto`). While it is on, every new album starts with grouping and the visitor view on, and the groups the worker creates are published at once without a name or a review. Turning the switch on is the owner's consent attestation for those albums. Existing albums are not changed; when grouping is turned on for one of them while the switch is on, its groups also publish themselves. The studio can still name, hide, merge, fix or delete any group, and turn the view or the grouping off per album.

## What the studio does

`/admin/albums/<id>` → **الأشخاص** (`/admin/albums/<id>/people`).

| Step | What happens |
|---|---|
| Tick the consent box, «فعّل التجميع وابدأ التحليل» | Every ready photo of the album is queued. Upload and publishing never wait for it. |
| Status | «بانتظار التحليل» → «جارٍ التحليل» → «بحاجة للمراجعة» → «جاهز», or «فشل» with «أعد المحاولة» (safe: a photo analysed again replaces its own result). |
| Review | Per group: type the name, «راجع الصور» (choose the cover, move wrong photos to another person, to a **new** person, or out of the group), «ادمج» two groups of one person, «أخفِ», «احذف». |
| Publish | «انشر» per group or «انشر المجموعات المسمّاة». A group without a name cannot be published (also enforced by the database). |
| «أظهر «الأشخاص» للزوار» | Per album. Only published groups are ever shown; one without a name appears as a face picture and a photo count. |
| «حذف بيانات التعرف» | Face vectors only (reviewed groups stay), or everything for the album. Deleting one person deletes that person's faces and vectors. |

Rules the review relies on:

- A group photo belongs to every person found in it. A photo with no clear face, or a face seen only once, stays in «كل الصور» only.
- A decision of the studio (moved, removed, merged) is never undone by the automatic grouping.
- New photos uploaded later join the people the album already has; strangers that appear at least twice become new draft groups.
- Hiding or deleting a photo, or unpublishing the album, removes it from every person at once (the public function checks publication on each read). Photos cannot move between albums; deleting a photo or an album deletes its faces.

## What a visitor gets

- «كل الصور» / «الأشخاص» tabs (only when the album has published people). A person's page shows their photos from that album, with «→ كل الأشخاص». The view is in the address (`?view=people`, `?person=<id>`), so Back works and a person can be linked.
- «تحديد الصور»: click toggles a photo instead of opening it; «تحديد الكل» works on what is shown (the album, or one person); the bar shows the count, «إلغاء التحديد» and «تنزيل المحدد». Outside selection mode a click opens the viewer exactly as before; the viewer also has «تنزيل».
- One photo is saved directly. Several become a ZIP named `sultan-records-<album>.zip`, files `sultan-records-<album>-0012.webp` (the photo's number in the album).
- No login, no selfie upload, no face search by visitors.

## How faces are processed

| Stage | Where | What |
|---|---|---|
| Queue | Postgres triggers | A photo that becomes `ready` in an album with grouping on gets one row in `album_face_scans` (`on conflict do nothing`). |
| Worker | `POST /api/jobs/process-faces` (`x-jobs-secret`), called by `pg_cron` every minute while work waits, and right after the admin turns grouping on | Claims photos in small batches (`for update skip locked`), reads the **display** copy (1600 px), one photo at a time, 40 s budget per run, 3 attempts with a growing wait. |
| Detect | YuNet 2023mar (MIT, 233 KB) | Whole image plus four overlapping tiles, so small faces in group photos are found. Faces under 40 px or under 0.8 confidence are ignored. |
| Describe | SFace 2021dec (Apache-2.0, 39 MB) | One 128-number vector per face. |
| Group | `src/features/face-grouping/cluster.ts` | Inside one album only. Two faces of the same photo are never one person. Groups of fewer than two faces are not created. |

Runtime: `onnxruntime-node` on the existing Vercel functions. Model files live in `web/models/face/` with their licences.

### Why this, and what it costs

| Option | Cost per 1,000 photos | Notes |
|---|---|---|
| **Open models on our own functions (chosen)** | **≈ $0 extra.** About 1 s of function time per photo in the worst case → 15–20 minutes of function time per 1,000 photos, inside the current plan | Photos and face vectors never leave our servers. No per-photo bill. Nothing to sign up for. |
| Amazon Rekognition (IndexFaces + SearchFaces) | ≈ $1 to index + ≈ $1 to search = **≈ $2**, plus $0.00001 per stored face per month | Better on hard faces, but sends every photo and keeps biometric templates at a third party; needs an AWS account, a data-processing agreement and a transfer disclosure. |
| Browser-side models in the admin's tab | $0 | Only works while the uploading tab stays open; not a background job. |

To compute for an album: `photos × ~1 s` of function time (measured on a desktop CPU: 11 ms to detect + 13 ms per face; the rest is download and decode, and Vercel CPUs are slower). A 1,000-photo album is analysed in roughly 20–30 one-minute cron runs.

### Accuracy measured before choosing

Measured on the public LFW benchmark, outside the repository (no face image is committed):

- same-person pairs accepted at similarity ≥ 0.45: 97.3 %, with 5 in 100,000 different-person pairs accepted; at ≥ 0.55: 88.6 % and 3 in a million.
- grouping, first version (two groups joined on one strong pair): on a larger sample (7,490 faces: 1,680 people with 2–12 photos, 800 with one) 50 wrong faces among 6,467 grouped; 1,593 people as one group, 2 split in two, 85 not grouped.
- grouping, current version (two groups joined only when all their faces resemble each other **on average** ≥ 0.55): 13 wrong faces among 6,370; 1,575 people as one group, 27 split, 78 not grouped.

Why it changed: in the first real album the first version put several children into one group. A chain of look-alike faces was enough to join groups. Children are faces the model separates badly, and the benchmark has almost none, so this was reproduced by pulling every benchmark vector towards a common direction (different people then look 0.25 similar on average instead of 0.10): the first version collapsed (4,904 wrong faces, one group holding 1,194 people), the current one did not (45 wrong faces, no group with more than 2 people). This is a simulation, not a measurement on children. The price is more people split into two groups, which the studio can merge.

**Cover of a group.** The worker sets the cover once, when a group has none: the face most like the rest of the group, among faces at least half as large as its largest (`pickCover`). On the benchmark, with one face of six blurred, the blurred one became the cover in 0 of 150 groups (strong blur) and 7 of 150 (light blur); the earlier rule (largest face × detector score) chose it in 23–40 of 150. A cover the studio chooses is never replaced.

**An album grouped by the first version** keeps its groups: grouping only ever touches faces that are still free. To group it again, delete the album's people data («احذف كل شيء») and turn grouping on again; the photos are analysed and grouped from scratch.

Real wedding photos are harder (veils, profile views, children, twins, motion blur). Expect some people split into two groups and an occasional wrong photo: that is what the review step is for, and why nothing is shown before it.

## How downloads work

- `POST /api/album-download {album, ids}` → the database keeps only ids that are visible photos of that public album (`album_download_start`), and limits each visitor (hashed address) to 12 ZIP requests an hour and 60 a day.
- `GET /api/album-download/<id>/part` streams a ZIP straight to the browser's own download. Nothing is built in the page's memory and nothing is stored on our side. A part stops taking photos after 40 s (functions end at 60 s) and closes as a valid archive; the page then starts the next part (`…-2.zip`). A fast connection gets an album in one or two files.
- Every photo is checked for publication again as it is written. One that was hidden meanwhile is skipped and listed in `missing-photos.txt`; the page says how many were not available.
- Only the published display copy (1600 px WebP) is delivered, the same file `/p/<id>/display` serves. **Originals are never downloadable**, and nothing is fetched from Facebook or any other source at download time: albums imported from the studio's Facebook page are downloaded from our own copies. Offering them for download assumes the studio holds the rights to these photos, as it does for showing them.

## Privacy

Face vectors are biometric data. What the code enforces:

- Off by default, per album, behind a consent attestation that is recorded (`people_consent_at`, `people_consent_by`).
- Vectors are readable by the worker only: the column has no grant to `anon` or `authenticated`, so not even a signed-in admin's browser can fetch it. Visitors read none of the tables; they get names, photo ids and the cover's box through `album_people_public()`.
- Nothing is compared across albums: every face and person carries `album_id`, and the foreign keys are composite.
- The studio can delete the vectors, a person, or everything for an album at any time.
- Names are typed by the studio. A generated group is never shown as an identity.

**Before turning it on for a real album (owner's decisions, not done by this change):**

1. The privacy policy page (`/privacy`, still marked as a legal draft) does not mention face grouping or downloads. Proposed text to review with a lawyer:

   > **تجميع صور الأشخاص في الألبومات.** في بعض الألبومات، وبموافقة أصحاب المناسبة، نحلّل صور الألبوم آليًا لتجميع صور كل شخص معًا داخل الألبوم نفسه. يجري التحليل على خوادم موقعنا ولا تُرسل الصور إلى جهة أخرى. نحفظ «بصمة» رقمية للوجه لهذا الغرض فقط، لا تُستخدم خارج الألبوم ولا تُقارن بألبومات أخرى، ولا تُعرض لأحد. الأسماء يكتبها الاستوديو ولا تُنشر إلا بعد مراجعته. لا نجمّع صور الأطفال بأسمائهم إلا بموافقة وليّ الأمر. يمكنك أن تطلب إزالة صورك أو اسمك أو حذف بصمة وجهك في أي وقت عبر واتساب أو الهاتف، وننفّذ الطلب دون تأخير.
   >
   > **تنزيل الصور.** يستطيع زوار الألبوم المنشور تنزيل نسخة العرض من صوره. إن لم ترغب في إتاحة تنزيل صورك فأخبرنا لنخفيها أو نخفي الألبوم.

2. Decide how consent is collected from the couple (a line in the contract or booking form is the simplest) and how guests are told (a line on the album page or the invitation). The attestation box only records that the studio confirms it has this.
3. Children: do not publish a child's group under a name without the guardian's consent; when unsure, hide the group.
4. Retention: decide how long vectors are kept after the review is finished. «احذف بصمات الوجوه وأبقِ المجموعات» keeps the published result and removes the biometric data.

## Operations

- **Production needs** (none applied by this change): migration `0050`; the Vault secret `jobs_url` must end in `/process-photos` (the face worker's address is derived from it) with `jobs_secret` as today; `IP_HASH_SECRET` and `CLIENT_IP_HEADER` set, as for the booking forms (the download limit uses them).
- **First deploy check**: the face worker loads a native library (`onnxruntime-node`, Linux x64 build only is kept in the bundle, see `next.config.ts`). After the preview deploy, call the worker once and read its log line; if the model cannot load, scans end as «فشل» and nothing else is affected.
- Logs: `[faces] …` lines per run (counts and milliseconds only; no ids, no names).
- Rollback: turn grouping off per album; or drop the cron job `process-faces`. The header of the migration lists what to drop.

## Tests

- Unit (`npm run test:unit`): geometry and vector storage, grouping scenarios (one person in many photos, several people in one photo, look-alikes in one photo, unclear face, existing people, repeatability), the ZIP writer (read back from its central directory), status rules, the avatar crop, and a smoke test that loads the real models on a generated picture.
- Database (`supabase test db`, `99d_album_people.sql`): queue idempotency, retry, replace-not-duplicate, cross-album protection, what anonymous visitors can and cannot read, hidden photo / unpublished album, merge, purge, download job filtering and the rate limit.
- Browser (`tests/e2e/album-people.spec.ts`): admin review flow, visitor views, selection, single and ZIP download, the worker route on generated pictures. Needs an isolated stack with `JOBS_SECRET`.

No photo of a real person is used in any test or fixture.
