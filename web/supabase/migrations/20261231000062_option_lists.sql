-- Owner request (2026-12-31): the admin's pick lists become editable.
--   * «المدينة» (events + customers): a list of Palestinian cities and towns instead of free text.
--   * «النوع» (event type) and «الحالة» (event status): add, rename, reorder, hide.
--   * «ملاحظة معدات (داخلية)»: a list of equipment items, picked with a quantity.
--
-- Storage choices (no existing row is modified, every current row stays valid):
--   * events.city, customers.city, events.event_type and events.equipment_note stay plain text with no check
--     constraint (there never was one). The list only drives the form; a value that is not (or no longer) in the
--     list still saves and still shows.
--   * events.status stays the enum public.event_status. The five enum values are the "base stages" that all
--     workflow logic uses (portal, calendar, Today, publishing, finance). A custom status is a list row mapped to
--     one base stage (base_status); the event stores the base stage in `status` as before and, additively, the
--     chosen custom row in the new nullable column events.status_option_id.
--   * "Delete" in the UI only hides a row (active = false). There is no delete grant: rows are never removed, so
--     events that use a hidden value keep it and still display it.

create table if not exists public.option_lists (
  id uuid primary key default gen_random_uuid(),
  list_key text not null check (list_key in ('city', 'event_type', 'event_status', 'equipment')),
  -- Stored in the business rows (events.city, events.event_type, ...). Fixed after insert.
  value text not null check (length(btrim(value)) between 1 and 120),
  label text not null check (length(btrim(label)) between 1 and 120),
  -- Optional group heading in the select (cities: the governorate).
  grp text check (grp is null or length(grp) <= 120),
  sort integer not null default 0,
  active boolean not null default true,
  -- Only for list_key = 'event_status': the base stage this status counts as.
  base_status public.event_status,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (list_key, value),
  constraint option_lists_base_status_only_for_status check ((list_key = 'event_status') = (base_status is not null))
);
create unique index if not exists option_lists_label_uniq on public.option_lists (list_key, label);
create index if not exists option_lists_key_sort_idx on public.option_lists (list_key, sort);

create trigger set_updated_at before update on public.option_lists
  for each row execute function app.set_updated_at();

-- key, value and base stage are fixed once a row exists (also enforced by the column grants below).
create or replace function app.option_lists_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.list_key is distinct from old.list_key or new.value is distinct from old.value
     or new.base_status is distinct from old.base_status then
    raise exception 'option list key, value and base stage are fixed' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger option_lists_guard before update on public.option_lists
  for each row execute function app.option_lists_guard();

alter table public.option_lists enable row level security;
revoke all on table public.option_lists from anon, authenticated, public;
grant select on public.option_lists to authenticated;
grant insert (list_key, value, label, grp, sort, active, base_status) on public.option_lists to authenticated;
grant update (label, grp, sort, active) on public.option_lists to authenticated;
grant all on public.option_lists to service_role;

drop policy if exists option_lists_staff_read on public.option_lists;
create policy option_lists_staff_read on public.option_lists for select to authenticated using (app.is_staff());
drop policy if exists option_lists_admin_insert on public.option_lists;
create policy option_lists_admin_insert on public.option_lists for insert to authenticated with check (app.is_admin());
drop policy if exists option_lists_admin_update on public.option_lists;
create policy option_lists_admin_update on public.option_lists for update to authenticated
  using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------- events.status_option_id (additive)
alter table public.events
  add column if not exists status_option_id uuid references public.option_lists(id) on delete set null;
create index if not exists events_status_option_idx on public.events (status_option_id);

-- The chosen status row must be a status whose base stage is the event's status. When the status changes by
-- another path (RPC, portal, older code) without touching status_option_id, the stale custom status is cleared.
create or replace function app.events_status_option_check()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_base public.event_status;
begin
  if new.status_option_id is null then
    return new;
  end if;
  select o.base_status into v_base from public.option_lists o
   where o.id = new.status_option_id and o.list_key = 'event_status';
  if v_base is not null and v_base = new.status then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.status_option_id is not distinct from old.status_option_id then
    new.status_option_id := null;
    return new;
  end if;
  raise exception 'status option does not match the event status' using errcode = '23514';
end $$;
create trigger events_status_option_check before insert or update of status, status_option_id on public.events
  for each row execute function app.events_status_option_check();

grant select (status_option_id) on public.events to authenticated;
grant insert (status_option_id) on public.events to authenticated;
grant update (status_option_id) on public.events to authenticated;

-- ---------------------------------------------------------------- seed
insert into public.option_lists (list_key, value, label, sort, base_status) values
  ('event_status', 'planned', 'مخطط', 10, 'planned'),
  ('event_status', 'shooting', 'تصوير', 20, 'shooting'),
  ('event_status', 'editing', 'مونتاج', 30, 'editing'),
  ('event_status', 'delivered', 'تم التسليم', 40, 'delivered'),
  ('event_status', 'archived', 'مؤرشف', 50, 'archived')
on conflict (list_key, value) do nothing;

insert into public.option_lists (list_key, value, label, sort) values
  ('event_type', 'wedding', 'عرس', 10),
  ('event_type', 'engagement', 'خطوبة', 20),
  ('event_type', 'graduation', 'تخرج', 30),
  ('event_type', 'festival', 'مهرجان', 40),
  ('event_type', 'commercial', 'تجاري', 50),
  ('event_type', 'dj', 'دي جي', 60),
  ('event_type', 'livestream', 'بث مباشر', 70),
  ('event_type', 'production', 'إنتاج', 80),
  ('event_type', 'other', 'أخرى', 90)
on conflict (list_key, value) do nothing;

-- Equipment, in the owner's order (from the studio's existing equipment notes).
insert into public.option_lists (list_key, value, label, sort) values
  ('equipment', 'كاميرا صور', 'كاميرا صور', 10),
  ('equipment', 'كاميرا فيديو', 'كاميرا فيديو', 20),
  ('equipment', 'كاميرا رونين', 'كاميرا رونين', 30),
  ('equipment', 'كاميرا عزل ثابتة', 'كاميرا عزل ثابتة', 40),
  ('equipment', 'كاميرا عزل على رونين', 'كاميرا عزل على رونين', 50),
  ('equipment', 'سماعة', 'سماعة', 60),
  ('equipment', 'مصوّرة', 'مصوّرة', 70)
on conflict (list_key, value) do nothing;

-- Cities and towns, grouped by governorate (the studio's own area first). value = label = the Arabic name.
insert into public.option_lists (list_key, value, label, grp, sort)
select 'city', x.name, x.name, g.grp, (g.gord * 1000 + x.ord)::int
from (values
  (1, 'محافظة جنين', array['جنين','ميثلون','قباطية','يعبد','عرابة','سيلة الظهر','جبع','برقين','اليامون','كفر راعي','الزبابدة','عجة','صانور','مركة','الجديدة','صير','سيريس','فقوعة','جلبون','دير غزالة','عرانة','كفر دان','السيلة الحارثية','عانين','رمانة','زبوبا','برطعة الشرقية','الكفير','مسلية','فحمة','كفيرت','دير أبو ضعيف','جلقموس','المغير','بيت قاد','عرقة','كفر قود','تعنك','الرامة','مخيم جنين']),
  (2, 'محافظة طوباس', array['طوباس','طمون','عقابا','تياسير','الفارعة','بردلة','عين البيضاء','كردلة']),
  (3, 'محافظة طولكرم', array['طولكرم','عنبتا','بلعا','دير الغصون','عتيل','علار','قفين','باقة الشرقية','كفر اللبد','بيت ليد','شويكة','فرعون','ذنابة','صيدا','النزلة الشرقية']),
  (4, 'محافظة نابلس', array['نابلس','حوارة','بيتا','عصيرة الشمالية','سبسطية','بيت فوريك','قبلان','عقربا','طلوزة','دير شرف','بورين','عصيرة القبلية','عوريف','بيت دجن','روجيب','عورتا','الباذان','سالم','عزموط','تل','اللبن الشرقية','قصرة','بزاريا','برقة','الناقورة']),
  (5, 'محافظة قلقيلية', array['قلقيلية','عزون','حبلة','كفر ثلث','جيوس','كفر قدوم','عزبة الطبيب','النبي إلياس','سنيريا','فلامية']),
  (6, 'محافظة سلفيت', array['سلفيت','بديا','كفل حارس','الزاوية','قراوة بني حسان','دير استيا','حارس','مسحة','كفر الديك','بروقين','جماعين','مردا','ياسوف','اسكاكا']),
  (7, 'محافظة رام الله والبيرة', array['رام الله','البيرة','بيرزيت','بيتونيا','سلواد','سنجل','ترمسعيا','دير دبوان','نعلين','بلعين','المزرعة الشرقية','عين يبرود','بيت لقيا','دير جرير','الطيبة','كفر مالك','عابود','عطارة','بيتين','كوبر']),
  (8, 'محافظة أريحا والأغوار', array['أريحا','العوجا','الجفتلك','النويعمة','الديوك','فصايل']),
  (9, 'محافظة القدس', array['القدس','العيزرية','أبو ديس','الرام','بيت حنينا','شعفاط','بيت إكسا','بيت عنان','قطنة','بدو','السواحرة الشرقية','عناتا','حزما','قلنديا','بيت صفافا','سلوان','العيسوية','صور باهر']),
  (10, 'محافظة بيت لحم', array['بيت لحم','بيت جالا','بيت ساحور','الخضر','الدوحة','تقوع','بيت فجار','العبيدية','زعترة','نحالين','حوسان','بتير','دار صلاح','ارطاس']),
  (11, 'محافظة الخليل', array['الخليل','دورا','يطا','حلحول','بني نعيم','سعير','الظاهرية','بيت أمر','الشيوخ','بيت أولا','ترقوميا','إذنا','صوريف','السموع','تفوح','بيت كاحل','خاراس','نوبا','دير سامت','بيت عوا','الكرمل']),
  (12, 'قطاع غزة', array['غزة','جباليا','بيت لاهيا','بيت حانون','دير البلح','النصيرات','البريج','المغازي','الزوايدة','خانيونس','بني سهيلا','عبسان الكبيرة','خزاعة','القرارة','رفح']),
  (13, 'الداخل', array['الناصرة','حيفا','عكا','يافا','اللد','الرملة','أم الفحم','الطيرة','الطيبة (المثلث)','باقة الغربية','كفر قاسم','قلنسوة','عرعرة','كفر قرع','سخنين','شفاعمرو','طمرة','عرابة البطوف','كفر كنا','رهط'])
) as g(gord, grp, names)
cross join lateral unnest(g.names) with ordinality as x(name, ord)
on conflict (list_key, value) do nothing;
