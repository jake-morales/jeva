-- Supabase Auth's admin createUser inserts the auth.users row first and merges
-- custom app_metadata in a follow-up UPDATE. Create/refresh the profile whenever
-- app_metadata carries a role, on INSERT or UPDATE. A user without a role gets no
-- profile, which means no access (helpers return null, RPCs raise).

-- The previous grants were not needed (trigger functions run regardless of the
-- inserting role's EXECUTE privilege); remove them to keep the surface minimal.
revoke execute on function private.handle_new_user() from supabase_auth_admin;
revoke usage on schema private from supabase_auth_admin;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  if coalesce(new.raw_app_meta_data ->> 'role', '') = '' then
    return new; -- no role assigned yet: no profile, no access
  end if;

  v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;

  insert into public.profiles (id, email, full_name, role, organization_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_app_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'full_name', ''),
    v_role,
    case when v_role = 'partner'
      then nullif(new.raw_app_meta_data ->> 'organization_id', '')::uuid
      else null end
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when excluded.full_name <> '' then excluded.full_name else public.profiles.full_name end,
        role = excluded.role,
        organization_id = excluded.organization_id;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update of raw_app_meta_data, email on auth.users
for each row execute function private.handle_new_user();
