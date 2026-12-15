-- Supabase Auth inserts into auth.users as supabase_auth_admin, so that role must be
-- able to reach the profile trigger function in the private schema.
-- (Superseded: revoked again in 20261215004944_profile_sync_from_app_metadata.sql.)
grant usage on schema private to supabase_auth_admin;
grant execute on function private.handle_new_user() to supabase_auth_admin;
