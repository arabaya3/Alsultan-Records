# Live photography upload (camera → album)

Owner request (2026-12-31). During a wedding the photographer's **Canon EOS R6 Mark II** sends every JPEG it takes,
over Wi-Fi (phone hotspot), to an SFTP server on the VPS. The app adds each file to the album with the same storage
and processing code as an admin upload. While the album's «تصوير لايف» is on, guests see each photo within ~30 s on
the album page, newest first, and the page refreshes itself. A QR code per album opens
`/work/albums/<slug>?selfie=1` (the selfie panel is built on `feature/selfie-search`).

## How it works

```
camera ──SFTP──▶ sftp container ──(shared volume /srv/live-inbox)──▶ app container
                 writes only to /inbox/<live_token>/           POST /api/jobs/live-ingest (every 5 s, from live-watch)
                                                               → checks → album_photos row → original to S3
                                                               → photo worker (thumb/display) → visible
```

- Folder = the album's `live_token` (32 hex characters, migration 0060), created when live mode is first switched
  on and shown to admins on the album page. The app creates the folder in the inbox for every album in live mode.
- Optional short folder name (`live_folder`, migration 0066), e.g. `wedding`: set on the album's live card. Latin
  lower-case letters, digits and `-`, 2–31 characters, unique. Both folders work; the app creates both. It must be a
  real folder: a symlink in the inbox is skipped by the camera (Canon refuses it) and by the ingest.
- Studio logo: every live photo gets `public/brand/live-watermark.png` in its top-right corner before it is stored
  (13% of the shorter side, 1.2% margin, upright after EXIF orientation, JPEG q96 4:4:4, EXIF and colour profile
  kept). If the logo cannot be added, the file stays in the inbox and is retried; it is never published without it.
- Each file: only `*.jpg|*.jpeg` names of plain characters; no links, no sub-folders; read only after its size and
  time have not changed for 8 s (and `.part`/`.tmp` names are waited for); JPEG start and end markers checked; size
  ≤ the album image limit; pixels ≤ `ALBUM_MAX_PIXELS` (enforced while making the web copies); sha256 dedupe within
  the album (a resent file is dropped). After the original is stored the local file is deleted.
- Live on → photo visible (`is_published = true`). Live off → files that still arrive are added **hidden** for the
  owner to review.
- Files in an unknown or closed folder, or with another type, are never read and are deleted after 24 h.
- The album must be **published** (needs ≥ 1 ready photo) for guests to see it: upload or receive one photo, publish,
  then hand out the QR code.

## Ops steps on the VPS

1. **Apply migration** `web/supabase/migrations/20261231000060_album_live_mode.sql` (owner approval; check
   `migration list` and the dry-run first). Until it is applied the card and live behaviour stay hidden.
2. **Inbox volume** on the host, owned by the uid used by both containers (example 1001):
   `sudo mkdir -p /srv/live-inbox && sudo chown 1001:1001 /srv/live-inbox && sudo chmod 770 /srv/live-inbox`
3. **Compose services** (add next to the app; names are examples):

   ```yaml
   services:
     app:
       # … existing app service …
       environment:
         LIVE_INBOX_DIR: /srv/live-inbox
         LIVE_SFTP_HOST: live.example.com      # what the camera connects to (DNS name or the VPS IP)
         LIVE_SFTP_PORT: "2222"
         LIVE_SFTP_USER: camera
         LIVE_SFTP_BASE_DIR: /inbox            # path as the camera sees it
       volumes:
         - /srv/live-inbox:/srv/live-inbox     # the app user (uid 1001) must be able to read/delete/mkdir here

     sftp:
       image: atmoz/sftp:alpine               # pin a digest in production
       restart: unless-stopped
       ports:
         - "2222:22"
       volumes:
         - /srv/live-inbox:/home/camera/inbox
         - ./sftp/ssh_host_ed25519_key:/etc/ssh/ssh_host_ed25519_key:ro   # keep the host key stable (camera trusts it once)
         - ./sftp/users.conf:/etc/sftp/users.conf:ro
       # users.conf (one line, NOT in Git):  camera:<encrypted-password>:e:1001:1001
       #   make the hash with: openssl passwd -6   (or use a long random plain password without :e)
       # atmoz/sftp chroots the user to /home/camera (root-owned, read-only); only /home/camera/inbox is writable.
       # No shell, no port forwarding (internal-sftp + ForceCommand in the image).

     live-watch:
       image: node:22-alpine
       restart: unless-stopped
       command: ["node", "/app/scripts/live-ingest-watch.mjs"]
       volumes:
         - ./web/scripts/live-ingest-watch.mjs:/app/scripts/live-ingest-watch.mjs:ro
       environment:
         LIVE_INGEST_URL: http://app:3000/api/jobs/live-ingest
         JOBS_SECRET: ${JOBS_SECRET}           # same secret as the other job routes
         LIVE_INGEST_EVERY_MS: "5000"
   ```

   The watcher holds no storage or database keys: it only pokes the app. All checks and S3 writes happen in the app
   with its existing server env (`S3_*`, `ALBUM_STORAGE_WRITE`, Supabase service key). Nothing is logged except file
   names and counts.
4. **Firewall**: open only the SFTP port (`ufw allow 2222/tcp`). Optionally `fail2ban` on the sftp container log.
   Do not expose the app's internal port; Caddy stays as it is.
5. **Password**: long random (the camera stores it). Give it to the owner/photographer directly; it is never shown in
   the admin. Rotate after the season or if a camera is lost.
6. **Check**: switch live on for a test album, `sftp -P 2222 camera@live.example.com`, `put test.jpg inbox/<token>/`;
   within ~10 s `docker compose logs live-watch` shows `added 1`, and the album card counter goes up.

Notes: one shared account writes to all album folders; an album folder name is the only thing that separates albums,
so treat it like a password too (it is visible only to admins). The worker processes up to 8 photos per call; RAW is
not accepted from the camera (JPEG only).

## إعداد الكاميرا — Canon EOS R6 Mark II (للمالك/المصوّر)

قبل الحفلة:
1. في لوحة التحكم افتح الألبوم ← بطاقة «تصوير لايف» ← «بدء التصوير اللايف». تظهر: الخادم، المنفذ، اسم المستخدم، ومجلد الألبوم.
2. فعّل نقطة الاتصال (Hotspot) في الهاتف، وتأكد أن عليه إنترنت.

على الكاميرا (أسماء القوائم قد تختلف قليلاً حسب إصدار البرنامج الثابت):
1. القائمة ← **الشبكة (Network)** ← **إعدادات الاتصال (Connection settings)** ← اختر خانة فارغة (SET1…) ← **إنشاء بالمعالج (Create with wizard)**.
2. نوع الاتصال: **نقل FTP (FTP transfer)**.
3. اختر شبكة الواي فاي: **نقطة اتصال الهاتف**، وأدخل كلمة سر الشبكة.
4. إعدادات الخادم:
   - **وضع FTP: SFTP**.
   - **عنوان الخادم**: كما في البطاقة (مثل live.example.com).
   - **المنفذ**: كما في البطاقة (مثل 2222).
   - **اسم المستخدم وكلمة المرور**: اسم المستخدم من البطاقة، وكلمة المرور من المسؤول التقني.
   - **المجلد الهدف (Target folder)**: «تحديد مجلد» واكتب مسار مجلد الألبوم من البطاقة كما هو، مثل `/inbox/0123…cdef`. إذا حفظت اسماً قصيراً للمجلد في البطاقة (مثل `wedding`) يصير المسار `/inbox/wedding`.
   - عند أول اتصال تسأل الكاميرا عن **الوثوق بالخادم (بصمة المفتاح)**: اختر موافق.
5. بعد الحفظ: **إعدادات نقل FTP (FTP transfer settings)**:
   - **النقل التلقائي (Auto transfer)**: تفعيل.
   - **نوع الملف المنقول**: **JPEG فقط** (إذا كنت تصوّر RAW+JPEG تبقى ملفات RAW على البطاقة).
   - **حجم JPEG المنقول**: **M** أو **S1** للسرعة على إنترنت الهاتف؛ **L** إذا كان الإنترنت قوياً (الأصل الكامل يبقى على البطاقة).
   - **إعادة النقل عند الفشل**: تفعيل إن وُجد.
6. صوّر صورة تجربة: يجب أن يرتفع العدّاد في بطاقة «تصوير لايف» خلال ثوانٍ.

أثناء الحفلة: الكاميرا ترسل كل صورة فور التقاطها. إذا انقطع الإنترنت تعيد الكاميرا المحاولة، والصور المكررة لا تُضاف مرتين.
بعد الحفلة: «إيقاف التصوير اللايف». أي صور تصل بعدها تُضاف مخفية حتى تظهرها بنفسك.

رمز QR: من البطاقة «تنزيل الرمز» أو «طباعة»، وضعه على الطاولات. يفتح صفحة الألبوم ومعها سؤال السيلفي («هل توافق تتصور سيلفي؟ ما بنحفظ الصورة») ليجد الضيف صوره.
