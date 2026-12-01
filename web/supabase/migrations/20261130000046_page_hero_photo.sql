-- 0046 (was 0044; renumbered: version 20261130000044 is restore_auth_user_trigger) — owner request (2026-11-30): one background photo for the inner pages' title band («خلفية الصفحات»), chosen
-- in the dashboard separately from the home hero photo. Empty = the previous behaviour (the site hero photo, else the
-- first published album cover). It points at an album photo like hero_cover_photo_id: the image is only ever served
-- through the gated /p/<id>/display route, which re-checks publication on every request. Deleting the photo clears it.
--
-- Rollback: alter table public.business_settings drop column page_hero_photo_id;

alter table public.business_settings
  add column page_hero_photo_id uuid references public.album_photos(id) on delete set null;
create index business_settings_page_hero_idx on public.business_settings (page_hero_photo_id);
-- 0005 grants table-wide SELECT (anon, authenticated) and UPDATE (authenticated; RLS admin only). Explicit for intent.
grant select (page_hero_photo_id) on public.business_settings to anon, authenticated;
