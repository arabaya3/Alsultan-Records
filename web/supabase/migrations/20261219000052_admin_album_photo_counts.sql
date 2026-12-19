-- Admin albums list: photo counts per album in one grouped query.
-- The page used to read every album_photos row (paged with offsets) and count in the app; each row went through
-- the table's RLS (app.album_is_public per row), which made the page take seconds and grow with the photo count.
-- Staff only: the function checks app.is_admin() itself, since security definer skips RLS.
create or replace function public.admin_album_photo_counts()
returns table (album_id uuid, total integer, visible integer, open integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select p.album_id,
           count(*)::integer,
           (count(*) filter (where p.is_published and p.upload_status = 'ready'))::integer,
           (count(*) filter (where p.upload_status <> 'ready'))::integer
    from public.album_photos p
    where p.deleted_at is null
    group by p.album_id;
end $$;
revoke all on function public.admin_album_photo_counts() from public, anon;
grant execute on function public.admin_album_photo_counts() to authenticated;
