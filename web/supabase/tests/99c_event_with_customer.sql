-- 0049 New customer + event in one transaction; same permissions as the two separate inserts.
-- Users (LOCAL DEV seed): owner a1, admin a2, customer b1, staff s1.
begin;
select plan(7);
update public.app_settings set require_staff_mfa = false where id = 1;

select ok(not has_function_privilege('anon', 'public.create_event_with_customer(jsonb, jsonb)', 'execute'), 'anon cannot call it');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
create temp table _ev on commit drop as
  select public.create_event_with_customer('{"full_name": "عميل اختبار مشترك", "phone": "0599000000"}', '{"title": "عرس اختبار مشترك", "event_date": "2026-12-20"}') as id;
reset role;
select is((select count(*)::int from public.events e join public.customers c on c.id = e.customer_id where e.id = (select id from _ev) and c.full_name = 'عميل اختبار مشترك'), 1, 'event created and linked to the new customer');
select is((select status::text from public.events where id = (select id from _ev)), 'planned', 'status defaults to planned');
select is((select phone from public.customers where full_name = 'عميل اختبار مشترك'), '0599000000', 'customer phone stored');

-- A failing event leaves no customer behind.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select throws_ok($$select public.create_event_with_customer('{"full_name": "عميل يتيم"}', '{"title": "x", "status": "not-a-status"}')$$, '22P02', null, 'bad event rejected');
select throws_ok($$select public.create_event_with_customer('{"full_name": ""}', '{"title": "عرس"}')$$, '23514', null, 'customer name required');
reset role;
select is((select count(*)::int from public.customers where full_name = 'عميل يتيم'), 0, 'no customer left behind');

select * from finish();
rollback;
