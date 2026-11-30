-- Changing a user's role no longer forces profiles.mfa_required = true.
-- Staff MFA is governed by the owner's switch (app_settings.require_staff_mfa);
-- forcing the per-user flag made that switch ineffective for every promoted user.
-- The per-user flag is left as it is.

create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_owner() then
    raise exception 'owner only' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'owners cannot change their own role' using errcode = '42501';
  end if;
  update public.profiles
     set role = p_role
   where id = p_user_id;
  if not found then raise exception 'user not found' using errcode = 'P0002'; end if;
end;
$$;
