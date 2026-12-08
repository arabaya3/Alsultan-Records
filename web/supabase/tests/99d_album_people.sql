-- 0050: people in an album + ZIP download jobs. Everything is created here and rolled back. No real person or photo:
-- "faces" are rows with an all-zero vector.
--   album A (published): p1..p5 ready+published · p6 ready but hidden · p7 still processing
--   album B (published): one photo, one person (to prove nothing crosses albums)
begin;
select plan(53);

create function pg_temp.pid(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000d0a0' || n)::uuid $$;
create function pg_temp.face(i int) returns jsonb language sql immutable as $$
  select jsonb_build_object('i', i, 'x', 0.1 + i * 0.3, 'y', 0.1, 'w', 0.2, 'h', 0.2, 's', 0.95, 'px', 120,
                            'e', encode(decode(repeat('00', 512), 'hex'), 'base64')) $$;

insert into public.photo_albums (id, slug, title, is_published) values
  ('00000000-0000-4000-8000-0000000d0a00', 'pgtap-people-a', 'pgTAP people A', true),
  ('00000000-0000-4000-8000-0000000d0b00', 'pgtap-people-b', 'pgTAP people B', true);
insert into public.album_photos (id, album_id, storage_path_original, mime, bytes, upload_status, is_published, sort_order, variants)
select pg_temp.pid(n), '00000000-0000-4000-8000-0000000d0a00', 'albums/00000000-0000-4000-8000-0000000d0a00/' || pg_temp.pid(n) || '/original.jpg',
       'image/jpeg', 10, case when n = 7 then 'processing' else 'ready' end, n <> 6, n,
       jsonb_build_object('thumb', 'albums/00000000-0000-4000-8000-0000000d0a00/' || pg_temp.pid(n) || '/thumb.webp',
                          'display', 'albums/00000000-0000-4000-8000-0000000d0a00/' || pg_temp.pid(n) || '/display.webp')
from generate_series(1, 7) n;
insert into public.album_photos (id, album_id, storage_path_original, mime, bytes, upload_status, is_published, variants)
values ('00000000-0000-4000-8000-0000000d0b01', '00000000-0000-4000-8000-0000000d0b00',
        'albums/00000000-0000-4000-8000-0000000d0b00/00000000-0000-4000-8000-0000000d0b01/original.jpg', 'image/jpeg', 10, 'ready', true,
        jsonb_build_object('thumb', 'albums/00000000-0000-4000-8000-0000000d0b00/00000000-0000-4000-8000-0000000d0b01/thumb.webp',
                           'display', 'albums/00000000-0000-4000-8000-0000000d0b00/00000000-0000-4000-8000-0000000d0b01/display.webp'));

-- ---------------------------------------------------------------- switch + queue
select is((select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000d0a00'), 0,
  'nothing is queued while grouping is off');
select throws_ok($$update public.photo_albums set people_grouping = true where id = '00000000-0000-4000-8000-0000000d0a00'$$, '23514', null,
  'grouping cannot be turned on without a recorded consent');
update public.photo_albums set people_grouping = true, people_consent_at = now() where id = '00000000-0000-4000-8000-0000000d0a00';
select is((select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000d0a00'), 6,
  'turning it on queues every ready photo (the hidden one too, not the one still processing)');
update public.photo_albums set people_grouping = false where id = '00000000-0000-4000-8000-0000000d0a00';
update public.photo_albums set people_grouping = true where id = '00000000-0000-4000-8000-0000000d0a00';
select is((select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000d0a00'), 6,
  'turning it off and on again queues nothing twice');
update public.album_photos set upload_status = 'ready' where id = pg_temp.pid(7);
update public.album_photos set upload_status = 'ready' where id = pg_temp.pid(7);
select is((select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000d0a00'), 7,
  'a photo that becomes ready later is queued once');
select is((select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000d0b00'), 0,
  'an album without grouping is never queued');

select is((select count(*)::int from public.claim_face_scans(50) c where c.album_id = '00000000-0000-4000-8000-0000000d0a00' and c.path like '%/display.webp'), 7,
  'the worker claims the queued photos with their display copy');
select is((select count(*)::int from public.claim_face_scans(50)), 0, 'a claimed photo is not handed out twice');

-- ---------------------------------------------------------------- results
select ok(public.complete_face_scan(pg_temp.pid(1), true, null, 'test-model', jsonb_build_array(pg_temp.face(0), pg_temp.face(1))), 'p1: two faces stored');
select ok(public.complete_face_scan(pg_temp.pid(2), true, null, 'test-model', jsonb_build_array(pg_temp.face(0))), 'p2: one face');
select ok(public.complete_face_scan(pg_temp.pid(3), true, null, 'test-model', jsonb_build_array(pg_temp.face(0))), 'p3: one face');
select ok(public.complete_face_scan(pg_temp.pid(4), true, null, 'test-model', '[]'::jsonb), 'p4: no face is a result, not a failure');
select ok(public.complete_face_scan(pg_temp.pid(5), false, 'boom', null, null), 'p5: failure recorded');
select ok(public.complete_face_scan(pg_temp.pid(6), true, null, 'test-model', jsonb_build_array(pg_temp.face(0))), 'p6 (hidden photo): one face');
select ok(public.complete_face_scan(pg_temp.pid(7), true, null, 'test-model', jsonb_build_array(pg_temp.face(0))), 'p7: one face');
select is((select status || ':' || face_count from public.album_face_scans where photo_id = pg_temp.pid(4)), 'done:0', 'a photo without faces is done with zero faces');
select ok(not public.complete_face_scan(pg_temp.pid(1), true, null, 'test-model', jsonb_build_array(pg_temp.face(0))), 'a result for a photo that is not being analysed is ignored');
-- analysed again (retry): its faces are replaced, not added
update public.album_face_scans set status = 'processing' where photo_id = pg_temp.pid(1);
select public.complete_face_scan(pg_temp.pid(1), true, null, 'test-model', jsonb_build_array(pg_temp.face(0), pg_temp.face(1)));
select is((select count(*)::int from public.album_faces where photo_id = pg_temp.pid(1)), 2, 'analysing a photo again never duplicates its faces');

select is(public.requeue_face_scans('00000000-0000-4000-8000-0000000d0a00'), 1, 'retry puts the failed photo back in the queue');
select is((select status || ':' || attempts from public.album_face_scans where photo_id = pg_temp.pid(5)), 'pending:0', 'with a fresh attempt budget');

-- ---------------------------------------------------------------- grouping
-- person A = p1 face 0 + p2 ; person B = p1 face 1 + p3
create temporary table t_groups as
select jsonb_build_array(
  (select jsonb_agg(id) from public.album_faces where (photo_id, face_index) in ((pg_temp.pid(1), 0), (pg_temp.pid(2), 0))),
  (select jsonb_agg(id) from public.album_faces where (photo_id, face_index) in ((pg_temp.pid(1), 1), (pg_temp.pid(3), 0)))) as g;
select is(public.apply_face_clusters('00000000-0000-4000-8000-0000000d0a00', '[]'::jsonb, (select g from t_groups)), 2, 'two groups become two people');
select is(public.apply_face_clusters('00000000-0000-4000-8000-0000000d0a00', '[]'::jsonb, (select g from t_groups)), 0, 'the same result applied again creates nobody');
select is((select count(*)::int from public.album_people where album_id = '00000000-0000-4000-8000-0000000d0a00' and status = 'draft' and name is null), 2,
  'new people are unnamed drafts');
select is((select count(distinct person_id)::int from public.album_faces where photo_id = pg_temp.pid(1)), 2, 'a group photo belongs to both people');

create temporary table t_people as
select (select person_id from public.album_faces where photo_id = pg_temp.pid(2)) as a,
       (select person_id from public.album_faces where photo_id = pg_temp.pid(3)) as b;
insert into public.album_people (id, album_id, name, status) values ('00000000-0000-4000-8000-0000000d0bff', '00000000-0000-4000-8000-0000000d0b00', 'Person B-album', 'published');
select throws_ok($$update public.album_faces set person_id = '00000000-0000-4000-8000-0000000d0bff' where photo_id = pg_temp.pid(2)$$, '23503', null,
  'a face can never be attached to a person of another album');
select throws_ok($$update public.album_people set status = 'published' where id = (select a from t_people)$$, '23514', null,
  'a group cannot be published before the studio names it');

-- ---------------------------------------------------------------- what visitors get
update public.album_people set name = 'Test Person A', status = 'published' where id = (select a from t_people);
grant select on t_people to anon, authenticated;
set local role anon;
select is((select count(*)::int from public.album_people_public('00000000-0000-4000-8000-0000000d0a00')), 0, 'visitors get nobody while the people view is off');
select throws_ok('select 1 from public.album_people', '42501', null, 'anon cannot read people');
select throws_ok('select 1 from public.album_faces', '42501', null, 'anon cannot read faces');
select throws_ok('select 1 from public.album_face_scans', '42501', null, 'anon cannot read the queue');
select throws_ok('select 1 from public.album_download_jobs', '42501', null, 'anon cannot read download jobs');
select throws_ok($$select * from public.album_download_start('pgtap-people-a', array[gen_random_uuid()], 'x', 'h')$$, '42501', null, 'anon cannot create a job directly');
reset role;
set local role authenticated;
select throws_ok('select embedding from public.album_faces', '42501', null, 'no signed-in user reads a face vector through the API');
reset role;

update public.photo_albums set people_public = true where id = '00000000-0000-4000-8000-0000000d0a00';
set local role anon;
select is((select array_agg(name) from public.album_people_public('00000000-0000-4000-8000-0000000d0a00')), array['Test Person A'],
  'only the named, published person is shown (the draft is not)');
select is((select photo_ids from public.album_people_public('00000000-0000-4000-8000-0000000d0a00')), array[pg_temp.pid(1), pg_temp.pid(2)],
  'with the photos they appear in');
reset role;
update public.album_photos set is_published = false where id = pg_temp.pid(2);
update public.album_people set cover_face_id = (select id from public.album_faces where photo_id = pg_temp.pid(2)) where id = (select a from t_people);
set local role anon;
select is((select cover_photo_id from public.album_people_public('00000000-0000-4000-8000-0000000d0a00')), pg_temp.pid(1),
  'a hidden photo leaves the person and is never the cover, even when the studio chose it');
reset role;
update public.photo_albums set is_published = false where id = '00000000-0000-4000-8000-0000000d0a00';
set local role anon;
select is((select count(*)::int from public.album_people_public('00000000-0000-4000-8000-0000000d0a00')), 0, 'an unpublished album shows nobody');
reset role;

-- ---------------------------------------------------------------- downloads (album still unpublished here)
select is((select count(*)::int from public.album_download_start('pgtap-people-a', array[pg_temp.pid(1)], 'x', 'pgtap-ip')), 0,
  'no download job for an album that is not public');
update public.photo_albums set is_published = true where id = '00000000-0000-4000-8000-0000000d0a00';
select is((select total from public.album_download_start('pgtap-people-a',
    array[pg_temp.pid(3), pg_temp.pid(1), pg_temp.pid(2), pg_temp.pid(6), '00000000-0000-4000-8000-0000000d0b01'::uuid], 'x', 'pgtap-ip')), 2,
  'a job keeps only this album''s visible photos (hidden photos and another album''s are dropped)');
select is((select photo_ids::text || positions::text from public.album_download_jobs where ip_hash = 'pgtap-ip'),
  array[pg_temp.pid(1), pg_temp.pid(3)]::text || '{1,2}', 'in album order, numbered as a visitor sees them');
do $$ begin
  for i in 1..11 loop perform * from public.album_download_start('pgtap-people-a', array[pg_temp.pid(1)], 'x', 'pgtap-ip'); end loop;
end $$;
select throws_ok($$select * from public.album_download_start('pgtap-people-a', array[pg_temp.pid(1)], 'x', 'pgtap-ip')$$, 'P0001', 'rate limited',
  'the 13th ZIP request of an hour from one address is refused');

-- ---------------------------------------------------------------- the studio's corrections
select ok(public.album_people_merge((select b from t_people), (select a from t_people), null), 'merge B into A');
select is((select count(*)::int from public.album_people where album_id = '00000000-0000-4000-8000-0000000d0a00'), 1, 'one person is left');
select is((select count(*)::int from public.album_faces where person_id = (select a from t_people)), 3, 'who has every appearance, once per photo');
select is((select coalesce(person_id::text, 'free') || ':' || assigned_by from public.album_faces where photo_id = pg_temp.pid(1) and face_index = 1), 'free:admin',
  'the second face of the shared photo is released as a decision of the studio');
select is(public.apply_face_clusters('00000000-0000-4000-8000-0000000d0a00', '[]'::jsonb,
    (select jsonb_build_array(jsonb_agg(id)) from public.album_faces where (photo_id, face_index) in ((pg_temp.pid(1), 1), (pg_temp.pid(6), 0)))), 0,
  'automatic grouping never takes a face the studio decided about');
delete from public.album_photos where id = pg_temp.pid(3);
select is((select count(*)::int from public.album_faces where photo_id = pg_temp.pid(3)) + (select count(*)::int from public.album_face_scans where photo_id = pg_temp.pid(3)), 0,
  'deleting a photo deletes its faces and its scan');
select throws_ok($$select public.album_people_purge('00000000-0000-4000-8000-0000000d0a00', 'everything')$$, '22023', null, 'purge needs a known scope');
select is(public.album_people_purge('00000000-0000-4000-8000-0000000d0a00', 'vectors'), 5, 'purging vectors clears every stored vector');
select is((select count(*)::int from public.album_faces where album_id = '00000000-0000-4000-8000-0000000d0a00' and embedding is not null)
        + (select 1 - count(*)::int from public.album_people where album_id = '00000000-0000-4000-8000-0000000d0a00'), 0, 'and keeps the reviewed person');
select public.album_people_purge('00000000-0000-4000-8000-0000000d0a00', 'all');
select is((select count(*)::int from public.album_faces where album_id = '00000000-0000-4000-8000-0000000d0a00')
        + (select count(*)::int from public.album_people where album_id = '00000000-0000-4000-8000-0000000d0a00')
        + (select count(*)::int from public.album_face_scans where album_id = '00000000-0000-4000-8000-0000000d0a00'), 0, 'purging all leaves no recognition data');
select ok((select not people_grouping and not people_public from public.photo_albums where id = '00000000-0000-4000-8000-0000000d0a00'), 'and turns grouping and the people view off');
select is((select count(*)::int from public.album_people where album_id = '00000000-0000-4000-8000-0000000d0b00'), 1, 'another album is untouched');

select * from finish();
rollback;
