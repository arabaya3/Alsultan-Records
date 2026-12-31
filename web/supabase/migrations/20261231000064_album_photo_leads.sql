-- «اختر الصور التي تريد أن تظهر أولاً» (owner, 2026-12-31): photos the admin chose to lead the album.
-- The order itself stays in sort_order; this flag remembers which photos belong to the leading group, so a later
-- «أولاً» batch goes after the earlier ones and before everything else (it was remembered per browser before).
-- Admin-only: anon keeps its column grant (id, album_id, width, height, alt_text, sort_order) and never sees it.
alter table public.album_photos add column if not exists leads_album boolean not null default false;

grant update (leads_album) on public.album_photos to authenticated;
