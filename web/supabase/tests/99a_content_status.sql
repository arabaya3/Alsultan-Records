-- 0047 One content state (draft | published | hidden) for videos and albums, kept in step with is_published.
begin;
select plan(20);

delete from public.showcase_videos;
insert into public.showcase_videos (id, youtube_id, source_url, title, category, status) values
  ('00000000-0000-4000-8000-00000000c0a1', 'CCCCCCCCCC1', 'https://www.youtube.com/watch?v=CCCCCCCCCC1', 'مسودة', 'wedding', 'draft');
insert into public.showcase_videos (id, youtube_id, source_url, title, category, is_published) values
  ('00000000-0000-4000-8000-00000000c0a2', 'CCCCCCCCCC2', 'https://www.youtube.com/watch?v=CCCCCCCCCC2', 'قديم منشور', 'wedding', true),
  ('00000000-0000-4000-8000-00000000c0a3', 'CCCCCCCCCC3', 'https://www.youtube.com/watch?v=CCCCCCCCCC3', 'قديم غير منشور', 'wedding', false);

select is((select is_published from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a1'), false, 'draft insert: not published');
select is((select status from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a2'), 'published', 'insert by is_published=true: status published');
select is((select status from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a3'), 'draft', 'insert by is_published=false: status draft');

update public.showcase_videos set status = 'published' where id = '00000000-0000-4000-8000-00000000c0a1';
select is((select is_published from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a1'), true, 'status published -> is_published true');
update public.showcase_videos set status = 'hidden' where id = '00000000-0000-4000-8000-00000000c0a1';
select is((select is_published from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a1'), false, 'status hidden -> is_published false');
update public.showcase_videos set is_published = true where id = '00000000-0000-4000-8000-00000000c0a1';
select is((select status from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a1'), 'published', 'legacy is_published=true -> status published');
update public.showcase_videos set is_published = false where id = '00000000-0000-4000-8000-00000000c0a1';
select is((select status from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a1'), 'hidden', 'legacy unpublish of a published row -> hidden');
update public.showcase_videos set is_published = false, title = 'عنوان آخر' where id = '00000000-0000-4000-8000-00000000c0a3';
select is((select status from public.showcase_videos where id = '00000000-0000-4000-8000-00000000c0a3'), 'draft', 'a draft stays a draft on other edits');
select throws_ok($$update public.showcase_videos set status = 'archived' where id = '00000000-0000-4000-8000-00000000c0a1'$$, '23514', null, 'unknown status rejected');

-- Visitors still see published rows only (RLS on is_published unchanged).
set local role anon;
select is((select count(*)::int from public.showcase_videos), 1, 'anon sees only the published video');
reset role;

-- Albums
insert into public.photo_albums (id, slug, title, status) values
  ('00000000-0000-4000-8000-00000000c0b1', 'status-draft-album', 'ألبوم مسودة', 'draft');
select is((select is_published from public.photo_albums where id = '00000000-0000-4000-8000-00000000c0b1'), false, 'album draft insert: not published');
select is((select published_at from public.photo_albums where id = '00000000-0000-4000-8000-00000000c0b1'), null, 'album draft: no published_at');
update public.photo_albums set status = 'published' where id = '00000000-0000-4000-8000-00000000c0b1';
select is((select is_published from public.photo_albums where id = '00000000-0000-4000-8000-00000000c0b1'), true, 'album status published -> is_published');
select isnt((select published_at from public.photo_albums where id = '00000000-0000-4000-8000-00000000c0b1'), null, 'album published_at stamped by the existing trigger');
update public.photo_albums set status = 'hidden' where id = '00000000-0000-4000-8000-00000000c0b1';
set local role anon;
select is((select count(*)::int from public.photo_albums where id = '00000000-0000-4000-8000-00000000c0b1'), 0, 'anon cannot see a hidden album');
reset role;
select is((select status from public.photo_albums where id = '00000000-0000-4000-8000-00000000c0b1'), 'hidden', 'album hidden');

-- Grants: like is_published, never to anon.
select ok(not has_column_privilege('anon', 'public.showcase_videos', 'status', 'select'), 'anon cannot read video status');
select ok(not has_column_privilege('anon', 'public.photo_albums', 'status', 'select'), 'anon cannot read album status');
select ok(has_column_privilege('authenticated', 'public.showcase_videos', 'status', 'update'), 'authenticated may update video status (RLS: admins only)');
select ok(has_column_privilege('authenticated', 'public.photo_albums', 'status', 'update'), 'authenticated may update album status (RLS: admins only)');

select * from finish();
rollback;
