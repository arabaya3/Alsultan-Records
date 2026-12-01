-- Home page draft (admin redesign, phase 4): edits made in «الصفحة الرئيسية» are kept as a draft until the admin
-- presses «انشر التعديلات», or dropped with «تراجع عن التعديلات». Visitors keep seeing the published page meanwhile.
--
-- One row per edited thing: ('hero', '1') holds the changed hero columns of business_settings; ('section', <key>) the
-- changed columns of that site_sections row. The payload holds only the columns the admin changed (a patch).
-- The public site never reads this table: it reads business_settings / site_sections exactly as before.
--
-- publish_home_draft() and discard_home_draft() run as the caller (security invoker): the same RLS policies and column
-- grants as today's direct saves decide what may change (owner/admin only), and the existing audit triggers on
-- business_settings / site_sections record every published change. Draft rows are audited too.
-- Booking steps (process_steps) keep their own per-step publish switch and are not part of the draft.
--
-- Rollback: drop function public.publish_home_draft(); drop function public.discard_home_draft(); drop table public.home_drafts;

create table public.home_drafts (
  kind text not null check (kind in ('hero', 'section')),
  key text not null check (char_length(key) between 1 and 40),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  primary key (kind, key),
  constraint home_drafts_hero_key check (kind <> 'hero' or key = '1')
);
create index home_drafts_updated_by_idx on public.home_drafts (updated_by);
create trigger set_updated_at before update on public.home_drafts
  for each row execute function app.set_updated_at();
create trigger stamp_updated_by before insert or update on public.home_drafts
  for each row execute function app.stamp_updated_by();
create trigger audit after insert or update or delete on public.home_drafts
  for each row execute function app.audit_trigger();

alter table public.home_drafts enable row level security;
revoke all on table public.home_drafts from anon, authenticated, public;
grant select, insert, update, delete on public.home_drafts to authenticated;
grant all on public.home_drafts to service_role;
create policy home_drafts_admin_all on public.home_drafts for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

-- Apply every draft row to the live tables, then clear the draft. All or nothing.
create or replace function public.publish_home_draft()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_hero jsonb;
  v_now record;
  v_cur record;
  v_sec record;
  v_n integer := 0;
begin
  if not app.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select payload into v_hero from public.home_drafts where kind = 'hero' and key = '1' for update;
  if v_hero is not null and v_hero <> '{}'::jsonb then
    select hero_stat_photos, hero_stat_videos into v_cur from public.business_settings where id = 1;
    -- Same rule as the direct save (0042): a changed starting number counts from what is public at publish time.
    if (v_hero ? 'hero_stat_photos' and (v_hero ->> 'hero_stat_photos')::int is distinct from v_cur.hero_stat_photos)
       or (v_hero ? 'hero_stat_videos' and (v_hero ->> 'hero_stat_videos')::int is distinct from v_cur.hero_stat_videos) then
      select * into v_now from public.hero_media_counts();
      if v_hero ? 'hero_stat_photos' and (v_hero ->> 'hero_stat_photos')::int is distinct from v_cur.hero_stat_photos then
        v_hero := v_hero || jsonb_build_object('hero_stat_photos_since', case when v_hero -> 'hero_stat_photos' = 'null'::jsonb then null else v_now.photos end);
      end if;
      if v_hero ? 'hero_stat_videos' and (v_hero ->> 'hero_stat_videos')::int is distinct from v_cur.hero_stat_videos then
        v_hero := v_hero || jsonb_build_object('hero_stat_videos_since', case when v_hero -> 'hero_stat_videos' = 'null'::jsonb then null else v_now.videos end);
      end if;
    end if;
    update public.business_settings b
       set (hero_title, hero_subtitle, hero_primary_label, hero_secondary_label, booking_message, hero_cover_photo_id,
            hero_cover_source, hero_promo_source, hero_promo_video_id, hero_stat_videos, hero_stat_photos, hero_stat_events,
            page_hero_photo_id, hero_stat_photos_since, hero_stat_videos_since)
         = (select r.hero_title, r.hero_subtitle, r.hero_primary_label, r.hero_secondary_label, r.booking_message, r.hero_cover_photo_id,
                   r.hero_cover_source, r.hero_promo_source, r.hero_promo_video_id, r.hero_stat_videos, r.hero_stat_photos, r.hero_stat_events,
                   r.page_hero_photo_id, r.hero_stat_photos_since, r.hero_stat_videos_since
              from jsonb_populate_record(b, v_hero) r)
     where b.id = 1;
    v_n := v_n + 1;
  end if;

  for v_sec in select key, payload from public.home_drafts where kind = 'section' order by key for update loop
    update public.site_sections s
       set (title, intro, is_visible, sort_order, item_limit, featured_ids, stat_value)
         = (select r.title, r.intro, r.is_visible, r.sort_order, r.item_limit, r.featured_ids, r.stat_value
              from jsonb_populate_record(s, v_sec.payload) r)
     where s.key = v_sec.key;
    v_n := v_n + 1;
  end loop;

  delete from public.home_drafts where true;
  return v_n;
end $$;

create or replace function public.discard_home_draft()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  if not app.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.home_drafts where true;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function public.publish_home_draft() from public, anon;
revoke execute on function public.discard_home_draft() from public, anon;
grant execute on function public.publish_home_draft() to authenticated, service_role;
grant execute on function public.discard_home_draft() to authenticated, service_role;
