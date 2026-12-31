-- Owner request (2027-01-01): a short folder name for the camera, e.g. "wedding", instead of the 32-character
-- live_token. The camera's menu makes the long name hard to type. The ingest reads both folders; the token stays.
--
--   live_folder  optional short folder name (Latin letters, digits, "-", 2–31 chars, so never a live_token).
--                Unique across albums. NOT readable by visitors, like live_token.

alter table public.photo_albums
  add column if not exists live_folder text
    check (live_folder is null or live_folder ~ '^[a-z0-9][a-z0-9-]{1,30}$');

create unique index if not exists photo_albums_live_folder_uniq on public.photo_albums (live_folder) where live_folder is not null;

grant select (live_folder) on public.photo_albums to authenticated;
grant update (live_folder) on public.photo_albums to authenticated;
-- Writes still pass the existing admin-only RLS update policy on photo_albums; the worker uses the service role.
