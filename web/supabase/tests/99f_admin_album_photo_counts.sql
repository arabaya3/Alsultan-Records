-- 0052: photo counts for the admin albums list, in one grouped query. Synthetic rows only, rolled back.
-- Seed users: owner a1, staff a3 (see 10_rls_and_rpcs.sql).
begin;
select plan(5);

insert into public.photo_albums (id, slug, title, is_published) values ('00000000-0000-4000-8000-0000000f0a00', 'pgtap-counts', 'pgTAP counts', true);
insert into public.album_photos (id, album_id, storage_path_original, mime, bytes, upload_status, is_published, deleted_at, variants)
select v.id::uuid, a.id, 'albums/' || a.id || '/' || v.id || '/original.jpg', 'image/jpeg', 10, v.st, v.pub, v.del,
       case when v.st = 'ready' then jsonb_build_object('thumb', 'albums/' || a.id || '/' || v.id || '/thumb.webp', 'display', 'albums/' || a.id || '/' || v.id || '/display.webp') else '{}'::jsonb end
from (values ('00000000-0000-4000-8000-0000000f0a00'::uuid)) a(id),
     (values ('00000000-0000-4000-8000-0000000f0a01', 'ready', true, null::timestamptz),
             ('00000000-0000-4000-8000-0000000f0a02', 'ready', false, null),
             ('00000000-0000-4000-8000-0000000f0a03', 'pending', false, null),
             ('00000000-0000-4000-8000-0000000f0a04', 'ready', true, now())) v(id, st, pub, del);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select is((select total || '/' || visible || '/' || open from public.admin_album_photo_counts() where album_id = '00000000-0000-4000-8000-0000000f0a00'),
  '3/1/1', 'owner: all live photos, the visible ones, the unfinished ones (a deleted photo is not counted)');
select is((select count(*)::int from public.admin_album_photo_counts() where album_id = '00000000-0000-4000-8000-0000000f0a00'), 1, 'one row per album');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a3","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select throws_ok('select * from public.admin_album_photo_counts()', '42501', null, 'staff who are not admins are refused');
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok('select * from public.admin_album_photo_counts()', '42501', null, 'anon cannot call it');
reset role;

select ok(not has_function_privilege('anon', 'public.admin_album_photo_counts()', 'execute'), 'no execute grant for anon');

select * from finish();
rollback;
