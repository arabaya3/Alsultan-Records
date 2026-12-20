-- Owner decision (2026-12-20): published album photos are shown to visitors as the uploaded original, unchanged,
-- in the photo viewer. The owner accepted that visitors can download the original file and that camera metadata
-- (including GPS) in it reaches them. Thumb and display copies are unchanged and still carry no metadata.
-- Same publication rules as before: a row only while the photo is published, ready and not deleted AND its album is
-- published, not archived and not deleted. Storage policies are NOT changed: an original kept on Supabase Storage
-- stays unreadable to the anonymous key, so only originals on S3 are served (the /p route reads S3 itself).
create or replace function public.album_photo_object_ref(p_photo_id uuid, p_variant text)
returns table (provider text, path text) language sql stable security definer set search_path = '' as $$
  select p.storage_provider,
         case when p_variant = 'original' then p.storage_path_original else p.variants ->> p_variant end
  from public.album_photos p
  join public.photo_albums a on a.id = p.album_id
  where p_variant in ('thumb', 'display', 'original')
    and p.id = p_photo_id and p.is_published and p.upload_status = 'ready' and p.deleted_at is null
    and a.is_published and a.archived_at is null and a.deleted_at is null;
$$;
revoke all on function public.album_photo_object_ref(uuid, text) from public;
grant execute on function public.album_photo_object_ref(uuid, text) to anon, authenticated, service_role;
