-- Owner request (2026-12-31): visits per city/town in the dashboard (Jenin, Nablus...), next to countries (0057).
-- Only a two-letter country code, an English city name from the offline GeoIP file and a daily count: the IP
-- address is looked up in memory on the site's server and never sent here or stored anywhere.
create table if not exists public.site_daily_cities (
  day date not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  city text not null check (char_length(city) between 1 and 80),
  hits integer not null default 0 check (hits >= 0),
  primary key (day, country, city)
);

alter table public.site_daily_cities enable row level security;
revoke all on table public.site_daily_cities from anon, authenticated, public;
grant select on public.site_daily_cities to authenticated;
grant all on public.site_daily_cities to service_role;
drop policy if exists site_daily_cities_admin_read on public.site_daily_cities;
create policy site_daily_cities_admin_read on public.site_daily_cities for select to authenticated using (app.is_admin());

-- +1 for today (Hebron day) in one city. Called by the site's /api/hit route on a page view.
-- The name is normalised (control characters removed, spaces collapsed, trimmed); empty or over 80 characters is ignored.
create or replace function public.track_city(p_country text, p_city text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_city text;
begin
  if p_country is null or p_country !~ '^[A-Z]{2}$' or p_city is null then
    return;
  end if;
  v_city := btrim(regexp_replace(regexp_replace(p_city, '[[:cntrl:]]', '', 'g'), '\s+', ' ', 'g'));
  if v_city = '' or char_length(v_city) > 80 then
    return;
  end if;
  insert into public.site_daily_cities (day, country, city, hits)
  values ((now() at time zone 'Asia/Hebron')::date, p_country, v_city, 1)
  on conflict (day, country, city) do update set hits = public.site_daily_cities.hits + 1;
end $$;
revoke all on function public.track_city(text, text) from public;
grant execute on function public.track_city(text, text) to anon, authenticated, service_role;
