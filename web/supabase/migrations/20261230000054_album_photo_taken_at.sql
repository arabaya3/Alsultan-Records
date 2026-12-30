-- Owner request (2026-12-30): order an album's photos by when they were taken, and suggest the occasion date.
-- taken_at is the camera's own clock from EXIF (DateTimeOriginal), read in the admin's browser at upload. No time
-- zone: cameras do not record one reliably. Null for photos uploaded before this, or without EXIF.
-- Not granted to anon: the capture time is not shown to visitors.
alter table public.album_photos add column if not exists taken_at timestamp without time zone;

-- Admins write it right after an upload (same row-level policies as the other upload columns).
grant update (taken_at) on public.album_photos to authenticated;

create index if not exists album_photos_album_taken_at_idx on public.album_photos (album_id, taken_at) where deleted_at is null;
