-- 0043 — a Facebook post may carry up to 500 photos (owner 2026-11-30; was 100 in 0035).
-- Albums now go up as one multi-photo Page post; the app caps the selection at the same 500.
-- Only the upper bound changes; existing rows (all ≤ 100) stay valid.
--
-- Rollback (only while no row has more than 100 photos):
--   alter table public.facebook_album_posts drop constraint facebook_album_posts_photo_ids_check;
--   alter table public.facebook_album_posts add constraint facebook_album_posts_photo_ids_check
--     check (cardinality(photo_ids) between 1 and 100);

alter table public.facebook_album_posts drop constraint facebook_album_posts_photo_ids_check;
alter table public.facebook_album_posts add constraint facebook_album_posts_photo_ids_check
  check (cardinality(photo_ids) between 1 and 500);
