-- «+ عميل جديد» inside the new-event form (admin redesign, phase 5): the customer and the event are created together,
-- in one transaction — if the event cannot be saved, the customer is not left behind either.
--
-- security invoker: the caller's own RLS policies and grants on customers / events decide, exactly as the two separate
-- inserts the admin makes today (owner/admin only). The existing audit triggers record both rows.
--
-- Rollback: drop function public.create_event_with_customer(jsonb, jsonb);

create or replace function public.create_event_with_customer(p_customer jsonb, p_event jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_customer uuid;
  v_event uuid;
begin
  if not app.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(btrim(p_customer ->> 'full_name'), '') = '' then
    raise exception 'customer name required' using errcode = '23514';
  end if;

  insert into public.customers (full_name, phone, email, city)
  values (
    btrim(p_customer ->> 'full_name'),
    nullif(btrim(p_customer ->> 'phone'), ''),
    nullif(btrim(p_customer ->> 'email'), ''),
    nullif(btrim(p_customer ->> 'city'), '')
  )
  returning id into v_customer;

  insert into public.events (customer_id, title, event_type, event_date, venue, city, status, public_slug,
                             seo_title, seo_description, highlight, coverage_notes, production_note, equipment_note)
  select v_customer, r.title, r.event_type, r.event_date, r.venue, r.city, coalesce(r.status, 'planned'), r.public_slug,
         r.seo_title, r.seo_description, r.highlight, r.coverage_notes, r.production_note, r.equipment_note
    from jsonb_populate_record(null::public.events, p_event) r
  returning id into v_event;

  return v_event;
end $$;

revoke execute on function public.create_event_with_customer(jsonb, jsonb) from public, anon;
grant execute on function public.create_event_with_customer(jsonb, jsonb) to authenticated, service_role;
