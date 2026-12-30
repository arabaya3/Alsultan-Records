-- Owner request (2026-12-30): visits per country in the dashboard.
-- Only a two-letter country code and a daily count: the IP address is looked up in memory on the
-- site's server (offline GeoIP file) and never sent here or stored anywhere.
create table if not exists public.site_daily_countries (
  day date not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  hits integer not null default 0 check (hits >= 0),
  primary key (day, country)
);

alter table public.site_daily_countries enable row level security;
revoke all on table public.site_daily_countries from anon, authenticated, public;
grant select on public.site_daily_countries to authenticated;
grant all on public.site_daily_countries to service_role;
drop policy if exists site_daily_countries_admin_read on public.site_daily_countries;
create policy site_daily_countries_admin_read on public.site_daily_countries for select to authenticated using (app.is_admin());

-- +1 for today (Hebron day) in one country. Called by the site's /api/hit route on a page view.
create or replace function public.track_country(p_country text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_country is null or p_country !~ '^[A-Z]{2}$' then
    return;
  end if;
  insert into public.site_daily_countries (day, country, hits)
  values ((now() at time zone 'Asia/Hebron')::date, p_country, 1)
  on conflict (day, country) do update set hits = public.site_daily_countries.hits + 1;
end $$;
revoke all on function public.track_country(text) from public;
grant execute on function public.track_country(text) to anon, authenticated, service_role;
