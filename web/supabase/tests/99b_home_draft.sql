-- 0048 Home page draft: admins keep edits apart, publish them all at once or drop them; visitors never see a draft.
-- Users (LOCAL DEV seed): owner a1, admin a2, customer b1, staff s1.
begin;
select plan(16);
update public.app_settings set require_staff_mfa = false where id = 1;
delete from public.home_drafts where true;
create temp table _before as select sort_order from public.site_sections where key = 'process';
update public.site_sections set is_visible = true where key = 'process';

select ok(not has_table_privilege('anon', 'public.home_drafts', 'select'), 'anon cannot read drafts');
select ok(not has_function_privilege('anon', 'public.publish_home_draft()', 'execute'), 'anon cannot publish');
select ok(not has_function_privilege('anon', 'public.discard_home_draft()', 'execute'), 'anon cannot discard');

-- admin writes a draft: the live rows stay as they are
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
insert into public.home_drafts (kind, key, payload) values
  ('hero', '1', '{"hero_title": "عنوان المسودة"}'),
  ('section', 'process', '{"title": "خطوات المسودة", "is_visible": false}');
select is((select count(*)::int from public.home_drafts), 2, 'admin keeps a draft');
select isnt((select hero_title from public.business_settings where id = 1), 'عنوان المسودة', 'live hero untouched by the draft');
select is((select is_visible from public.site_sections where key = 'process'), true, 'live section untouched by the draft');
reset role;

-- staff and customers neither see nor publish
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select is((select count(*)::int from public.home_drafts), 0, 'customer sees no draft');
select throws_ok($$select public.publish_home_draft()$$, '42501', null, 'customer cannot publish');
reset role;

-- admin publishes: live rows change, the draft is cleared, untouched columns keep their values
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select is(public.publish_home_draft(), 2, 'two draft rows published');
reset role;
select is((select hero_title from public.business_settings where id = 1), 'عنوان المسودة', 'hero title published');
select is((select title from public.site_sections where key = 'process'), 'خطوات المسودة', 'section title published');
select is((select is_visible from public.site_sections where key = 'process'), false, 'section visibility published');
select is((select sort_order from public.site_sections where key = 'process'), (select sort_order from _before), 'columns not in the draft keep their value');
select is((select count(*)::int from public.home_drafts), 0, 'draft cleared after publishing');
select ok(exists(select 1 from public.audit_events where entity_type = 'site_sections' and after ->> 'title' = 'خطوات المسودة'), 'published change is audited');

-- discard
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
insert into public.home_drafts (kind, key, payload) values ('hero', '1', '{"hero_title": "لن يُنشر"}');
do $$ begin perform public.discard_home_draft(); end $$;
reset role;
select is((select count(*)::int from public.home_drafts), 0, 'discard empties the draft');

select * from finish();
rollback;
