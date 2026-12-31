-- Owner request (2026-12-31): live photography at weddings. The photographer's camera (Canon EOS R6 Mark II, FTP
-- transfer over SFTP) sends every shot into a server folder named after the album's live_token; the site's ingest
-- worker (web/src/features/live-upload, POST /api/jobs/live-ingest, service role) adds each file to the album through
-- the normal storage + processing path. While live_mode is on, new photos are visible at once and the public album
-- page refreshes itself.
--
--   live_mode        on/off switch (admin). Visitors may read it: the album page shows newest first while live.
--   live_token       folder name for the camera (32 hex chars). NOT readable by visitors: knowing it lets anyone
--                    holding the SFTP password write into this album. Set when live mode is first switched on.
--   live_started_at  start of the current live session (the admin counter counts photos added since then).

alter table public.photo_albums
  add column if not exists live_mode boolean not null default false,
  add column if not exists live_token text check (live_token is null or live_token ~ '^[0-9a-f]{32}$'),
  add column if not exists live_started_at timestamptz;

create unique index if not exists photo_albums_live_token_uniq on public.photo_albums (live_token) where live_token is not null;

grant select (live_mode) on public.photo_albums to anon, authenticated;
grant select (live_token, live_started_at) on public.photo_albums to authenticated;
grant update (live_mode, live_token, live_started_at) on public.photo_albums to authenticated;
-- Writes still pass the existing admin-only RLS update policy on photo_albums; the worker uses the service role.
