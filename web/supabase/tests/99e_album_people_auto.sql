-- 0051: the owner's «تلقائي» switch. Everything is created here and rolled back. No real person or photo: "faces" are
-- rows with an all-zero vector.
begin;
select plan(14);

create function pg_temp.face(i int) returns jsonb language sql immutable as $$
  select jsonb_build_object('i', i, 'x', 0.1 + i * 0.3, 'y', 0.1, 'w', 0.2, 'h', 0.2, 's', 0.95, 'px', 120,
                            'e', encode(decode(repeat('00', 512), 'hex'), 'base64')) $$;
create function pg_temp.photo(album uuid, id uuid) returns void language sql as $$
  insert into public.album_photos (id, album_id, storage_path_original, mime, bytes, upload_status, is_published, variants)
  values (id, album, 'albums/' || album || '/' || id || '/original.jpg', 'image/jpeg', 10, 'ready', true,
          jsonb_build_object('thumb', 'albums/' || album || '/' || id || '/thumb.webp', 'display', 'albums/' || album || '/' || id || '/display.webp')) $$;

select is((select album_people_auto from public.app_settings where id = 1), false, 'the switch is off by default');

-- ---------------------------------------------------------------- off: as before
update public.app_settings set album_people_auto = false where id = 1;
insert into public.photo_albums (id, slug, title, is_published) values ('00000000-0000-4000-8000-0000000e0a00', 'pgtap-auto-off', 'pgTAP auto off', true);
select is((select people_grouping::text || people_public::text from public.photo_albums where id = '00000000-0000-4000-8000-0000000e0a00'), 'falsefalse',
  'off: a new album has no grouping and no people view');

-- ---------------------------------------------------------------- on: a new album needs nothing but its photos
update public.app_settings set album_people_auto = true where id = 1;
insert into public.photo_albums (id, slug, title, is_published) values ('00000000-0000-4000-8000-0000000e0b00', 'pgtap-auto-on', 'pgTAP auto on', true);
select is((select people_grouping::text || people_public::text || (people_consent_at is not null)::text from public.photo_albums where id = '00000000-0000-4000-8000-0000000e0b00'),
  'truetruetrue', 'on: a new album starts with grouping, the people view and a stamped consent');
select is((select people_grouping from public.photo_albums where id = '00000000-0000-4000-8000-0000000e0a00'), false, 'an album that existed before is not touched');

select pg_temp.photo('00000000-0000-4000-8000-0000000e0b00', '00000000-0000-4000-8000-0000000e0b01');
select pg_temp.photo('00000000-0000-4000-8000-0000000e0b00', '00000000-0000-4000-8000-0000000e0b02');
select pg_temp.photo('00000000-0000-4000-8000-0000000e0b00', '00000000-0000-4000-8000-0000000e0b03');
select pg_temp.photo('00000000-0000-4000-8000-0000000e0b00', '00000000-0000-4000-8000-0000000e0b04');
select is((select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000e0b00'), 4, 'its photos are queued as they become ready');
select is((select count(*)::int from public.claim_face_scans(50) c where c.album_id = '00000000-0000-4000-8000-0000000e0b00'), 4, 'the worker claims them');
select public.complete_face_scan(id, true, null, 'test-model', jsonb_build_array(pg_temp.face(0)))
from public.album_photos where album_id = '00000000-0000-4000-8000-0000000e0b00';

select is(public.apply_face_clusters('00000000-0000-4000-8000-0000000e0b00', '[]'::jsonb,
  jsonb_build_array((select jsonb_agg(id) from public.album_faces where photo_id in ('00000000-0000-4000-8000-0000000e0b01', '00000000-0000-4000-8000-0000000e0b02')))), 1,
  'the worker groups two faces into one person');
select is((select status || ':' || coalesce(name, '-') from public.album_people where album_id = '00000000-0000-4000-8000-0000000e0b00'), 'published:-',
  'on: the new person is published at once, without a name');

set local role anon;
select is((select count(*)::int from public.album_people_public('00000000-0000-4000-8000-0000000e0b00')), 1, 'visitors get the unnamed person');
select is((select name from public.album_people_public('00000000-0000-4000-8000-0000000e0b00')), null, 'its name is empty');
select is((select cardinality(photo_ids) from public.album_people_public('00000000-0000-4000-8000-0000000e0b00')), 2, 'with its two photos');
select throws_ok('select app.album_people_auto()', '42501', null, 'anon cannot call the switch helper');
reset role;

-- the studio hides the view for this album: it stays hidden
update public.photo_albums set people_public = false where id = '00000000-0000-4000-8000-0000000e0b00';
set local role anon;
select is((select count(*)::int from public.album_people_public('00000000-0000-4000-8000-0000000e0b00')), 0, 'hiding the people view of one album still works');
reset role;

-- ---------------------------------------------------------------- off again: new groups wait for review
update public.app_settings set album_people_auto = false where id = 1;
select public.apply_face_clusters('00000000-0000-4000-8000-0000000e0b00', '[]'::jsonb,
  jsonb_build_array((select jsonb_agg(id) from public.album_faces where photo_id in ('00000000-0000-4000-8000-0000000e0b03', '00000000-0000-4000-8000-0000000e0b04'))));
select is((select count(*)::int from public.album_people where album_id = '00000000-0000-4000-8000-0000000e0b00' and status = 'draft'), 1,
  'off: a new group waits for review');

select * from finish();
rollback;
