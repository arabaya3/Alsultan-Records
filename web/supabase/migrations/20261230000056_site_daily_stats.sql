-- Owner request (2026-12-30): visits, most-viewed albums and booking clicks, in the dashboard.
-- Counts only, per day and page: no IP address, no cookie, no visitor id, nothing that identifies a person.
create table if not exists public.site_daily_stats (
  day date not null,
  kind text not null check (kind in ('view', 'booking')),
  path text not null check (char_length(path) between 1 and 200 and path like '/%'),
  hits integer not null default 0 check (hits >= 0),
  primary key (day, kind, path)
);

alter table public.site_daily_stats enable row level security;
revoke all on table public.site_daily_stats from anon, authenticated, public;
grant select on public.site_daily_stats to authenticated;
grant all on public.site_daily_stats to service_role;
drop policy if exists site_daily_stats_admin_read on public.site_daily_stats;
create policy site_daily_stats_admin_read on public.site_daily_stats for select to authenticated using (app.is_admin());

-- The only way in: +1 for today (Hebron day) on one public page. Called by the site's /api/hit route.
create or replace function public.track_hit(p_kind text, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind not in ('view', 'booking') or p_path is null or char_length(p_path) > 200
     or p_path !~ '^/[A-Za-z0-9/_.?=&%-]*$' or p_path ~ '^/(admin|portal|api|auth|login|p/|r/)' then
    return;
  end if;
  insert into public.site_daily_stats (day, kind, path, hits)
  values ((now() at time zone 'Asia/Hebron')::date, p_kind, p_path, 1)
  on conflict (day, kind, path) do update set hits = public.site_daily_stats.hits + 1;
end $$;
revoke all on function public.track_hit(text, text) from public;
grant execute on function public.track_hit(text, text) to anon, authenticated, service_role;
