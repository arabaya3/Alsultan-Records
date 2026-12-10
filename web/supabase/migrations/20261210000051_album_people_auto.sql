-- 0051: people of an album can be published without a name, and (owner's switch) automatically.
--
-- Owner's decision 2026-12-10: uploading photos should be enough. With app_settings.album_people_auto on:
--   * a NEW album starts with face grouping on and its «الأشخاص» view shown (the owner's switch is the consent
--     attestation; people_consent_at is stamped, people_consent_by stays empty);
--   * the groups the worker creates are published at once, without a name.
-- With the switch off (the default), everything behaves as in 0050 except that a group may now be published
-- without a name. Albums that exist already are not touched: grouping is still turned on per album.
--
-- Unchanged: face vectors never leave the server, nothing is matched across albums, visitors only get published
-- people of a public album whose view is on, and the studio can still hide, merge, fix or delete any group and
-- turn the view or the grouping off per album.
--
-- Rollback: restore apply_face_clusters and album_people_public from 0050, drop the trigger and the two functions
-- below, drop app_settings.album_people_auto, and re-add album_people_published_named after naming or unpublishing
-- the unnamed published groups.

alter table public.app_settings add column album_people_auto boolean not null default false;

-- A published group no longer needs a name.
alter table public.album_people drop constraint album_people_published_named;

create or replace function app.album_people_auto()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.album_people_auto from public.app_settings s where s.id = 1), false);
$$;
revoke all on function app.album_people_auto() from public, anon, authenticated;
grant execute on function app.album_people_auto() to service_role;

-- New albums follow the owner's switch.
create or replace function app.album_people_auto_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app.album_people_auto() then
    new.people_grouping := true;
    new.people_public := true;
    new.people_consent_at := coalesce(new.people_consent_at, now());
  end if;
  return new;
end $$;
revoke all on function app.album_people_auto_defaults() from public, anon, authenticated;
create trigger album_people_auto_defaults before insert on public.photo_albums
  for each row execute function app.album_people_auto_defaults();

-- Same as 0050, except that a new group is published at once while the owner's switch is on.
create or replace function public.apply_face_clusters(p_album_id uuid, p_assign jsonb, p_groups jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare g jsonb; v_ids uuid[]; v_pid uuid; v_new int := 0;
  v_status text := case when app.album_people_auto() then 'published' else 'draft' end;
begin
  perform pg_advisory_xact_lock(hashtextextended('album-people:' || p_album_id::text, 0));
  update public.album_faces f
     set person_id = (x ->> 'person')::uuid
  from jsonb_array_elements(coalesce(p_assign, '[]'::jsonb)) x
  where f.id = (x ->> 'face')::uuid and f.album_id = p_album_id and f.person_id is null and f.assigned_by = 'auto'
    and exists (select 1 from public.album_people pe where pe.id = (x ->> 'person')::uuid and pe.album_id = p_album_id)
    -- one person appears once in a photo
    and not exists (select 1 from public.album_faces o
                    where o.photo_id = f.photo_id and o.person_id = (x ->> 'person')::uuid);
  for g in select * from jsonb_array_elements(coalesce(p_groups, '[]'::jsonb)) loop
    select array_agg(f.id) into v_ids from public.album_faces f
     where f.album_id = p_album_id and f.person_id is null and f.assigned_by = 'auto'
       and f.id in (select t::uuid from jsonb_array_elements_text(g) t);
    if coalesce(cardinality(v_ids), 0) >= 2 then
      insert into public.album_people (album_id, status) values (p_album_id, v_status) returning id into v_pid;
      update public.album_faces set person_id = v_pid where id = any (v_ids);
      v_new := v_new + 1;
    end if;
  end loop;
  return v_new;
end $$;

-- Same as 0050 without the name condition: `name` is null for a group the studio did not name.
create or replace function public.album_people_public(p_album_id uuid)
returns table (id uuid, name text, cover_photo_id uuid, cover_box real[], photo_ids uuid[])
language sql stable security definer set search_path = '' as $$
  select pe.id, pe.name, c.photo_id, array[c.bx, c.by, c.bw, c.bh], v.ids
  from public.album_people pe
  join public.photo_albums a on a.id = pe.album_id
  cross join lateral (
    select array_agg(distinct f.photo_id) as ids
    from public.album_faces f join public.album_photos p on p.id = f.photo_id
    where f.person_id = pe.id and p.is_published and p.upload_status = 'ready' and p.deleted_at is null
  ) v
  cross join lateral (
    select f.photo_id, f.bx, f.by, f.bw, f.bh
    from public.album_faces f join public.album_photos p on p.id = f.photo_id
    where f.person_id = pe.id and p.is_published and p.upload_status = 'ready' and p.deleted_at is null
    order by (f.id = pe.cover_face_id) desc nulls last, f.size_px * f.score desc, f.id
    limit 1
  ) c
  where pe.album_id = p_album_id and pe.status = 'published'
    and a.people_public and app.album_is_public(a.id) and v.ids is not null
  order by pe.sort_order, cardinality(v.ids) desc, pe.created_at, pe.id;
$$;
