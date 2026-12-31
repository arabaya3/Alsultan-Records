-- «أعطينا رأيك» (owner, 2026-12-31): visitors leave an opinion on the public site.
-- Submissions go into public.reviews (the table «التقييمات» and the home section already use), always as
-- 'pending' and without a customer account; nothing is public until an admin approves it.
-- Only the first name is stored (display_name), so nothing beyond a first name can ever reach the site.
-- The insert path is one security-definer RPC with its own validation and rate limit, granted to service_role
-- only (like public_submit_booking): the server action calls it after its bot check. anon gets no insert grant,
-- and anon still reads approved rows only (reviews_public_read is unchanged).

alter table public.reviews add column if not exists occasion text
  check (occasion is null or length(occasion) between 1 and 60);
-- true = sent from the public form (no account, not added by staff)
alter table public.reviews add column if not exists from_site boolean not null default false;

grant select (occasion) on public.reviews to anon;
grant insert (occasion), update (occasion) on public.reviews to authenticated;

create or replace function public.public_submit_review(
  p_name text,
  p_occasion text,
  p_rating int,
  p_body text,
  p_ip_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text := split_part(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), ' ', 1);
  v_occasion text := nullif(btrim(regexp_replace(coalesce(p_occasion, ''), '\s+', ' ', 'g')), '');
  v_body text := btrim(coalesce(p_body, ''));
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'bad request' using errcode = '22023';
  end if;
  if length(v_first) not between 2 and 40 then
    raise exception 'invalid name' using errcode = '22023', hint = 'name';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'invalid rating' using errcode = '22023', hint = 'rating';
  end if;
  if length(v_body) not between 5 and 1000 then
    raise exception 'invalid body' using errcode = '22023', hint = 'body';
  end if;
  if v_occasion is not null and length(v_occasion) > 60 then
    raise exception 'invalid occasion' using errcode = '22023', hint = 'occasion';
  end if;
  if not private.rate_limit_hit('review_ip', p_ip_hash, 3, 86400) then
    raise exception 'rate limited' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.reviews (customer_id, display_name, occasion, rating, body, status, from_site)
  values (null, v_first, v_occasion, p_rating, v_body, 'pending', true);
end $$;

revoke all on function public.public_submit_review(text, text, int, text, text) from public, anon, authenticated;
grant execute on function public.public_submit_review(text, text, int, text, text) to service_role;
