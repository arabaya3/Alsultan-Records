-- 0059: «لاقي صوري» / «شاهد كل صورك» — a visitor's selfie finds their photos (owner decision 2026-12-31).
--
-- The selfie itself never reaches the database: the server computes its face vector in memory, reads the stored
-- face vectors through the function below, compares them in memory and returns photo ids only.
--
-- What it adds (all three functions are granted to service_role ONLY; anon and authenticated cannot call them):
--   selfie_search_faces(p_album_id)  — face vectors of PUBLIC photos: the photo is published, ready, not deleted;
--                                      its album is published, not archived, not deleted, and the studio turned on
--                                      both face grouping (recorded consent, 0050) and the public «الأشخاص» view.
--                                      A face the studio put in a HIDDEN group is never returned. p_album_id null =
--                                      every such album.
--   selfie_search_albums(p_ids)      — title, slug and date of those albums (same rules), to label the results.
--   selfie_search_hit(p_ip_hash)     — rate limit: 12 searches per visitor per hour (private.rate_limit_hit).
--
-- Index: album_faces has no index for "every face that has a vector"; the partial index below serves the
-- site-wide search (and the per-album search through album_faces_album_idx as before).
--
-- No table, policy or grant on an existing object changes. Rollback: drop the three functions and the index.

create index if not exists album_faces_embedded_idx on public.album_faces (album_id, id) where embedding is not null;

create or replace function public.selfie_search_faces(p_album_id uuid default null)
returns table (album_id uuid, photo_id uuid, embedding bytea)
language sql stable security definer set search_path = '' as $$
  select f.album_id, f.photo_id, f.embedding
  from public.album_faces f
  join public.album_photos p on p.id = f.photo_id
  join public.photo_albums a on a.id = f.album_id
  left join public.album_people pe on pe.id = f.person_id
  where f.embedding is not null
    and (p_album_id is null or f.album_id = p_album_id)
    and p.is_published and p.upload_status = 'ready' and p.deleted_at is null
    and a.is_published and a.archived_at is null and a.deleted_at is null
    and a.people_grouping and a.people_public
    and (pe.id is null or pe.status <> 'hidden')
  order by f.album_id, f.id;
$$;
revoke all on function public.selfie_search_faces(uuid) from public, anon, authenticated;
grant execute on function public.selfie_search_faces(uuid) to service_role;

create or replace function public.selfie_search_albums(p_ids uuid[])
returns table (id uuid, slug text, title text, event_date date, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.slug, a.title, a.event_date, a.published_at
  from public.photo_albums a
  where a.id = any (p_ids)
    and a.is_published and a.archived_at is null and a.deleted_at is null
    and a.people_grouping and a.people_public;
$$;
revoke all on function public.selfie_search_albums(uuid[]) from public, anon, authenticated;
grant execute on function public.selfie_search_albums(uuid[]) to service_role;

create or replace function public.selfie_search_hit(p_ip_hash text)
returns boolean
language sql volatile security definer set search_path = '' as $$
  select private.rate_limit_hit('selfie_ip', p_ip_hash, 12, 3600);
$$;
revoke all on function public.selfie_search_hit(text) from public, anon, authenticated;
grant execute on function public.selfie_search_hit(text) to service_role;
