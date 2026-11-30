-- Restore provisioning of new auth users.
-- Production was baselined with `migration repair`, so the trigger on
-- auth.users from 20261015000003 never reached it: users created since then
-- have no profile and are signed out at login. Recreate the trigger and
-- backfill the users it missed. Idempotent.

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function app.handle_new_user();

insert into public.profiles (id, full_name, phone)
select u.id,
       coalesce(u.raw_user_meta_data ->> 'full_name', split_part(coalesce(u.email, ''), '@', 1)),
       u.phone
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

insert into public.customers (user_id, full_name, email, phone, created_by)
select p.id, coalesce(nullif(p.full_name, ''), 'Customer'), u.email, u.phone, p.id
from public.profiles p
join auth.users u on u.id = p.id
where p.role = 'customer'
  and not exists (select 1 from public.customers c where c.user_id = p.id);
