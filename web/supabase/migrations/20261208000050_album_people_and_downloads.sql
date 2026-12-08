-- 0050: people in a photo album (face grouping, reviewed by the studio) + ZIP download jobs.
--
-- What it adds
--   photo_albums.people_grouping  — the studio turned face grouping on for THIS album (needs a recorded consent
--                                   attestation: people_consent_at / people_consent_by). Off by default.
--   photo_albums.people_public    — visitors see the «الأشخاص» view. Off by default; only published people show.
--   album_face_scans              — one row per photo = the analysis queue (pending → processing → done | failed).
--   album_faces                   — one row per detected face = one appearance of a person in a photo. Holds the
--                                   face vector (`embedding`, 128 float32). Group photos have several rows.
--   album_people                  — a group of faces inside ONE album. `name` is typed by the studio; a group has no
--                                   name until then and can never be published without one.
--   album_download_jobs           — a visitor's ZIP request (ids checked against publication when it is created and
--                                   again for every photo while it is streamed).
--
-- Privacy rules enforced here
--   * Face vectors never leave the server: `embedding` has no grant to anon or authenticated (not even admins read it
--     through the API); only the worker (service role) does.
--   * Nothing is matched across albums: every face and person carries album_id and the foreign keys are composite
--     (a face can only point at a person of its own album).
--   * Anonymous visitors read none of these tables. They get published people of a public album through one
--     function, album_people_public(), which returns names, photo ids and the cover's box — no vectors.
--   * Every write goes through the server (service role) after the admin role check, like facebook_album_posts.
--   * Deleting a photo or an album deletes its scans, faces and people (cascade). album_people_purge() deletes the
--     vectors only, or everything, for one album.
--
-- Rollback: drop the cron job `process-faces`, the functions below, the four tables, the four photo_albums columns
-- and the two unique constraints. No existing row is rewritten by this migration.

-- ------------------------------------------------------------------ 1. album switches
alter table public.photo_albums
  add column people_grouping boolean not null default false,
  add column people_public boolean not null default false,
  add column people_consent_at timestamptz,
  add column people_consent_by uuid references public.profiles(id) on delete set null,
  add constraint photo_albums_people_consent_check check (not people_grouping or people_consent_at is not null);

grant select (people_grouping, people_public, people_consent_at) on public.photo_albums to authenticated;

-- Composite targets, so a face / person can never point into another album.
alter table public.album_photos add constraint album_photos_id_album_key unique (id, album_id);

-- ------------------------------------------------------------------ 2. people
create table public.album_people (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.photo_albums(id) on delete cascade,
  name text check (name is null or (char_length(btrim(name)) between 1 and 80 and name = btrim(name))),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  cover_face_id uuid,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  unique (id, album_id),
  -- a generated group is never shown as an identity: the studio types the name before it can be published
  constraint album_people_published_named check (status <> 'published' or name is not null)
);
create index album_people_album_idx on public.album_people (album_id);
create trigger set_updated_at before update on public.album_people
  for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.album_people
  for each row execute function app.audit_trigger();

-- ------------------------------------------------------------------ 3. faces (= appearances)
create table public.album_faces (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null,
  photo_id uuid not null,
  face_index smallint not null check (face_index between 0 and 63),
  -- box in fractions of the photo (0..1), top-left origin
  bx real not null check (bx between 0 and 1),
  by real not null check (by between 0 and 1),
  bw real not null check (bw > 0 and bw <= 1),
  bh real not null check (bh > 0 and bh <= 1),
  score real not null check (score between 0 and 1),
  size_px real not null check (size_px > 0),
  embedding bytea check (embedding is null or octet_length(embedding) = 512),
  person_id uuid,
  -- 'admin' = the studio decided (moved, removed): automatic grouping never touches the row again
  assigned_by text not null default 'auto' check (assigned_by in ('auto', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (photo_id, face_index),
  foreign key (photo_id, album_id) references public.album_photos (id, album_id) on delete cascade,
  foreign key (person_id, album_id) references public.album_people (id, album_id) on delete set null (person_id)
);
create index album_faces_album_idx on public.album_faces (album_id);
create index album_faces_person_idx on public.album_faces (person_id) where person_id is not null;
create trigger set_updated_at before update on public.album_faces
  for each row execute function app.set_updated_at();

alter table public.album_people
  add constraint album_people_cover_face_fkey foreign key (cover_face_id) references public.album_faces(id) on delete set null;

-- ------------------------------------------------------------------ 4. analysis queue
create table public.album_face_scans (
  photo_id uuid primary key,
  album_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts int not null default 0 check (attempts >= 0),
  started_at timestamptz,
  finished_at timestamptz,
  face_count int check (face_count is null or face_count >= 0),
  model text check (model is null or char_length(model) <= 60),
  last_error text check (last_error is null or char_length(last_error) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (photo_id, album_id) references public.album_photos (id, album_id) on delete cascade
);
create index album_face_scans_album_idx on public.album_face_scans (album_id, status);
create index album_face_scans_open_idx on public.album_face_scans (created_at) where status <> 'done';
create trigger set_updated_at before update on public.album_face_scans
  for each row execute function app.set_updated_at();

-- ------------------------------------------------------------------ 5. access
alter table public.album_people enable row level security;
alter table public.album_faces enable row level security;
alter table public.album_face_scans enable row level security;

create policy album_people_admin_read on public.album_people for select to authenticated using (app.is_admin());
create policy album_faces_admin_read on public.album_faces for select to authenticated using (app.is_admin());
create policy album_face_scans_admin_read on public.album_face_scans for select to authenticated using (app.is_admin());

revoke all on public.album_people, public.album_faces, public.album_face_scans from anon, authenticated;
grant select on public.album_people, public.album_face_scans to authenticated;
-- every column except `embedding`
grant select (id, album_id, photo_id, face_index, bx, by, bw, bh, score, size_px, person_id, assigned_by, created_at)
  on public.album_faces to authenticated;
grant all on public.album_people, public.album_faces, public.album_face_scans to service_role;

-- ------------------------------------------------------------------ 6. queue: a ready photo of a grouped album
-- Enqueued by the database, so every path that makes a photo ready is covered (server worker, browser-made copies,
-- imports). A photo that is processed again keeps its row: no second analysis, no duplicates.
create or replace function app.face_scan_enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.upload_status = 'ready' and new.deleted_at is null
     and exists (select 1 from public.photo_albums a
                 where a.id = new.album_id and a.people_grouping and a.deleted_at is null) then
    insert into public.album_face_scans (photo_id, album_id) values (new.id, new.album_id)
    on conflict (photo_id) do nothing;
  end if;
  return null;
end $$;
create trigger face_scan_enqueue after insert or update of upload_status, deleted_at on public.album_photos
  for each row execute function app.face_scan_enqueue();

-- Turning grouping on queues every ready photo the album already has.
create or replace function app.face_scan_enqueue_album()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.people_grouping and not old.people_grouping then
    insert into public.album_face_scans (photo_id, album_id)
    select p.id, p.album_id from public.album_photos p
    where p.album_id = new.id and p.upload_status = 'ready' and p.deleted_at is null
    on conflict (photo_id) do nothing;
  end if;
  return null;
end $$;
create trigger face_scan_enqueue_album after update of people_grouping on public.photo_albums
  for each row execute function app.face_scan_enqueue_album();

-- A scan the worker may take now. Failed scans retry twice with a growing wait; a worker that died mid-scan is
-- taken over after 10 minutes.
create or replace function app.face_scan_claimable(s public.album_face_scans)
returns boolean language sql stable set search_path = '' as $$
  select (s.status = 'pending'
       or (s.status = 'failed' and s.attempts < 3 and s.updated_at < now() - make_interval(mins => power(2, s.attempts)::int))
       or (s.status = 'processing' and s.attempts < 3 and s.started_at < now() - interval '10 minutes'))
    and exists (select 1 from public.album_photos p join public.photo_albums a on a.id = p.album_id
                where p.id = s.photo_id and p.deleted_at is null and p.upload_status = 'ready'
                  and coalesce(p.variants ->> 'display', '') <> ''
                  and a.people_grouping and a.deleted_at is null);
$$;

create or replace function public.claim_face_scans(p_limit integer default 8)
returns table (photo_id uuid, album_id uuid, provider text, path text)
language plpgsql security definer set search_path = '' as $$
begin
  -- a scan that died three times is a failure the admin can see and retry
  update public.album_face_scans s
     set status = 'failed', last_error = 'timed out', finished_at = now()
   where s.status = 'processing' and s.attempts >= 3 and s.started_at < now() - interval '10 minutes';
  return query
  with c as (
    select s.photo_id from public.album_face_scans s
    where app.face_scan_claimable(s)
    order by (s.status = 'pending') desc, s.created_at, s.photo_id
    limit greatest(1, least(coalesce(p_limit, 8), 50))
    for update skip locked
  ), u as (
    update public.album_face_scans q
       set status = 'processing', started_at = now(), attempts = q.attempts + 1
    from c where q.photo_id = c.photo_id
    returning q.photo_id, q.album_id
  )
  select u.photo_id, u.album_id, p.storage_provider, p.variants ->> 'display'
  from u join public.album_photos p on p.id = u.photo_id;
end $$;

-- p_faces: [{"i":0,"x":..,"y":..,"w":..,"h":..,"s":score,"px":size,"e":"<base64 of 512 bytes>"}]
-- A second completion of the same photo (retry, admin reset) replaces its faces: never duplicates.
create or replace function public.complete_face_scan(p_photo_id uuid, p_ok boolean, p_error text, p_model text, p_faces jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_album uuid; v_n int;
begin
  select s.album_id into v_album from public.album_face_scans s
   where s.photo_id = p_photo_id and s.status = 'processing' for update;
  if not found then return false; end if;
  if not coalesce(p_ok, false) then
    update public.album_face_scans
       set status = 'failed', last_error = left(coalesce(p_error, 'failed'), 400), finished_at = now()
     where photo_id = p_photo_id;
    return true;
  end if;
  delete from public.album_faces where photo_id = p_photo_id;
  insert into public.album_faces (album_id, photo_id, face_index, bx, by, bw, bh, score, size_px, embedding)
  select v_album, p_photo_id, (f ->> 'i')::smallint, (f ->> 'x')::real, (f ->> 'y')::real, (f ->> 'w')::real,
         (f ->> 'h')::real, (f ->> 's')::real, (f ->> 'px')::real, decode(f ->> 'e', 'base64')
  from jsonb_array_elements(coalesce(p_faces, '[]'::jsonb)) f
  on conflict (photo_id, face_index) do nothing;
  get diagnostics v_n = row_count;
  update public.album_face_scans
     set status = 'done', face_count = v_n, model = left(p_model, 60), last_error = null, finished_at = now()
   where photo_id = p_photo_id;
  return true;
end $$;

-- «أعد المحاولة»: failed (and stuck) scans go back to the queue with a fresh attempt budget.
create or replace function public.requeue_face_scans(p_album_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  -- photos that became ready while grouping was on but have no row (e.g. restored from the trash)
  insert into public.album_face_scans (photo_id, album_id)
  select p.id, p.album_id from public.album_photos p join public.photo_albums a on a.id = p.album_id
  where p.album_id = p_album_id and a.people_grouping and p.upload_status = 'ready' and p.deleted_at is null
  on conflict (photo_id) do nothing;
  update public.album_face_scans
     set status = 'pending', attempts = 0, last_error = null, started_at = null
   where album_id = p_album_id
     and (status = 'failed' or (status = 'processing' and started_at < now() - interval '10 minutes'));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ------------------------------------------------------------------ 7. grouping result (worker)
-- p_assign: [{"face":uuid,"person":uuid}]  faces joining a person that already exists
-- p_groups: [[faceId, ...], ...]           new people (at least two free faces each)
-- Only faces that are still free and automatic are touched, so a repeated or concurrent run changes nothing and a
-- decision of the studio is never overwritten. One run per album at a time (advisory lock).
create or replace function public.apply_face_clusters(p_album_id uuid, p_assign jsonb, p_groups jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare g jsonb; v_ids uuid[]; v_pid uuid; v_new int := 0;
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
      insert into public.album_people (album_id) values (p_album_id) returning id into v_pid;
      update public.album_faces set person_id = v_pid where id = any (v_ids);
      v_new := v_new + 1;
    end if;
  end loop;
  return v_new;
end $$;

-- Merge: every appearance of p_source becomes p_target's; a photo where both were found keeps one appearance.
create or replace function public.album_people_merge(p_source uuid, p_target uuid, p_actor uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_album uuid;
begin
  select s.album_id into v_album from public.album_people s join public.album_people t on t.album_id = s.album_id
   where s.id = p_source and t.id = p_target and s.id <> t.id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('album-people:' || v_album::text, 0));
  update public.album_faces f set person_id = null, assigned_by = 'admin'
   where f.person_id = p_source
     and exists (select 1 from public.album_faces o where o.photo_id = f.photo_id and o.person_id = p_target);
  update public.album_faces set person_id = p_target, assigned_by = 'admin' where person_id = p_source;
  delete from public.album_people where id = p_source;
  update public.album_people set updated_by = p_actor where id = p_target;
  return true;
end $$;

-- Delete recognition data of one album. 'vectors': the face vectors only (reviewed groups stay as they are, but new
-- photos can no longer join them automatically). 'all': scans, faces and people; grouping and the public view go off.
create or replace function public.album_people_purge(p_album_id uuid, p_scope text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if p_scope not in ('vectors', 'all') then raise exception 'invalid scope' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('album-people:' || p_album_id::text, 0));
  if p_scope = 'vectors' then
    update public.album_faces set embedding = null where album_id = p_album_id and embedding is not null;
    get diagnostics v_n = row_count;
    return v_n;
  end if;
  update public.photo_albums set people_grouping = false, people_public = false where id = p_album_id;
  delete from public.album_faces where album_id = p_album_id;
  get diagnostics v_n = row_count;
  delete from public.album_people where album_id = p_album_id;
  delete from public.album_face_scans where album_id = p_album_id;
  return v_n;
end $$;

revoke all on function app.face_scan_enqueue() from public, anon, authenticated;
revoke all on function app.face_scan_enqueue_album() from public, anon, authenticated;
revoke all on function app.face_scan_claimable(public.album_face_scans) from public, anon, authenticated;
grant execute on function app.face_scan_claimable(public.album_face_scans) to service_role;
revoke all on function public.claim_face_scans(integer) from public, anon, authenticated;
revoke all on function public.complete_face_scan(uuid, boolean, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.requeue_face_scans(uuid) from public, anon, authenticated;
revoke all on function public.apply_face_clusters(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.album_people_merge(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.album_people_purge(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_face_scans(integer) to service_role;
grant execute on function public.complete_face_scan(uuid, boolean, text, text, jsonb) to service_role;
grant execute on function public.requeue_face_scans(uuid) to service_role;
grant execute on function public.apply_face_clusters(uuid, jsonb, jsonb) to service_role;
grant execute on function public.album_people_merge(uuid, uuid, uuid) to service_role;
grant execute on function public.album_people_purge(uuid, text) to service_role;

-- ------------------------------------------------------------------ 8. what a visitor may read
-- Published, named people of a PUBLIC album whose «الأشخاص» view is on, with only the photos a visitor can see
-- (same conditions as album_photos_public_read). The cover is the studio's choice when that photo is visible, else
-- the clearest visible face. No vectors, no unreviewed groups, nothing for a hidden album.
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
  where pe.album_id = p_album_id and pe.status = 'published' and pe.name is not null
    and a.people_public and app.album_is_public(a.id) and v.ids is not null
  order by pe.sort_order, cardinality(v.ids) desc, pe.created_at, pe.id;
$$;
revoke all on function public.album_people_public(uuid) from public;
grant execute on function public.album_people_public(uuid) to anon, authenticated, service_role;

-- ------------------------------------------------------------------ 9. ZIP download jobs
-- The id is the visitor's key to the job (random, expires). photo_ids / positions are fixed when the job is
-- created, in album order; `positions` are the photos' numbers in the album (file names). The stream checks every
-- photo again, so a photo hidden after the job was created is not delivered.
create table public.album_download_jobs (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.photo_albums(id) on delete cascade,
  photo_ids uuid[] not null check (cardinality(photo_ids) between 1 and 5000),
  positions int[] not null,
  label text not null check (char_length(label) between 1 and 120),
  next_index int not null default 0 check (next_index >= 0),
  -- photos written to the running part so far (progress only; next_index moves when a part ends whole)
  sent int not null default 0 check (sent >= 0),
  part int not null default 0 check (part >= 0),
  skipped int not null default 0 check (skipped >= 0),
  status text not null default 'ready' check (status in ('ready', 'streaming', 'done', 'failed')),
  stream_started_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 hours',
  check (cardinality(positions) = cardinality(photo_ids))
);
create index album_download_jobs_expires_idx on public.album_download_jobs (expires_at);
create trigger set_updated_at before update on public.album_download_jobs
  for each row execute function app.set_updated_at();
alter table public.album_download_jobs enable row level security;
revoke all on public.album_download_jobs from anon, authenticated;
grant all on public.album_download_jobs to service_role;

-- Creates a job for the photos of p_ids that a visitor can see in this album right now. Limits per visitor
-- (hashed address): 12 ZIP requests an hour and 60 a day. Returns no row when nothing is downloadable.
create or replace function public.album_download_start(p_album_slug text, p_ids uuid[], p_label text, p_ip_hash text)
returns table (job_id uuid, total integer)
language plpgsql security definer set search_path = '' as $$
declare v_album uuid; v_ids uuid[]; v_pos int[]; v_id uuid;
begin
  if p_ids is null or cardinality(p_ids) < 1 or cardinality(p_ids) > 5000 then
    raise exception 'invalid selection' using errcode = '22023';
  end if;
  select a.id into v_album from public.photo_albums a where a.slug = p_album_slug and app.album_is_public(a.id);
  if not found then return; end if;
  if not private.rate_limit_hit('album_zip_ip', coalesce(p_ip_hash, 'unknown'), 12, 3600)
     or not private.rate_limit_hit('album_zip_ip_day', coalesce(p_ip_hash, 'unknown'), 60, 86400) then
    raise exception 'rate limited' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  select array_agg(v.id order by v.n), array_agg(v.n::int order by v.n) into v_ids, v_pos
  from (
    select p.id, row_number() over (order by p.sort_order, p.id) as n
    from public.album_photos p
    where p.album_id = v_album and p.is_published and p.upload_status = 'ready' and p.deleted_at is null
  ) v
  where v.id = any (p_ids);
  if v_ids is null then return; end if;
  delete from public.album_download_jobs where expires_at < now() - interval '1 day';
  insert into public.album_download_jobs (album_id, photo_ids, positions, label, ip_hash)
  values (v_album, v_ids, v_pos, left(coalesce(nullif(btrim(p_label), ''), 'album'), 120), p_ip_hash)
  returning id into v_id;
  return query select v_id, cardinality(v_ids);
end $$;
revoke all on function public.album_download_start(text, uuid[], text, text) from public, anon, authenticated;
grant execute on function public.album_download_start(text, uuid[], text, text) to service_role;

-- ------------------------------------------------------------------ 10. cron: call the face worker when work waits
-- Same Vault secrets as the photo worker: jobs_url (…/api/jobs/process-photos) and jobs_secret. The face route is
-- its sibling, so no new secret is needed. Nothing is called while no scan is claimable.
create or replace function app.invoke_face_jobs(p_reason text default 'cron')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_url text; v_key text; v_id bigint;
begin
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'jobs_url';
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'jobs_secret';
  if v_url is null or v_key is null or v_url !~ '/process-photos/?$' then return null; end if;
  if not exists (select 1 from public.album_face_scans s where s.status <> 'done' and app.face_scan_claimable(s)) then
    return null;
  end if;
  select net.http_post(url := regexp_replace(v_url, '/process-photos/?$', '/process-faces'),
    body := jsonb_build_object('reason', p_reason),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-jobs-secret', v_key), timeout_milliseconds := 55000) into v_id;
  return v_id;
exception when others then
  raise warning 'face jobs invoke failed: %', sqlerrm;
  return null;
end $$;
revoke execute on function app.invoke_face_jobs(text) from public, anon, authenticated;
select cron.schedule('process-faces', '* * * * *', $$select app.invoke_face_jobs('cron')$$);
