-- JEVA core schema: organizations, profiles, reports, documents, status history.
--
-- Security model (see README):
--   * Reads are governed by RLS (next migration).
--   * Workflow actions go through explicit RPC functions (workflow_rpcs migration).
--   * Direct writes from clients are revoked here, except the few RLS-guarded
--     document writes the upload flow needs.

-- ---------------------------------------------------------------------------
-- Private schema for internal helpers (not exposed through the Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('partner', 'staff', 'admin');

create type public.report_status as enum (
  'submitting',
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'changes_requested'
);

create type public.document_kind as enum ('narrative', 'financial');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  country text,
  created_at timestamptz not null default now()
);
comment on table public.organizations is 'Partner organizations (e.g. eye hospitals) that submit reports.';

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role public.app_role not null default 'partner',
  organization_id uuid references public.organizations (id) on delete restrict,
  created_at timestamptz not null default now(),
  -- partners must belong to an organization; staff/admin never do
  constraint profiles_org_matches_role check (
    (role = 'partner' and organization_id is not null)
    or (role <> 'partner' and organization_id is null)
  )
);
comment on table public.profiles is 'One row per auth user. Role and organization drive every access decision.';
create index profiles_organization_id_idx on public.profiles (organization_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  title text not null check (char_length(title) between 1 and 200),
  reporting_period text not null check (char_length(reporting_period) between 1 and 50),
  status public.report_status not null default 'submitting',
  created_by uuid not null references public.profiles (id) on delete restrict,
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.reports is 'A partner report. Status only changes through the workflow RPCs.';
create index reports_organization_id_idx on public.reports (organization_id);
create index reports_status_idx on public.reports (status);
create index reports_created_by_idx on public.reports (created_by);
create index reports_reviewed_by_idx on public.reports (reviewed_by);
create index reports_updated_at_idx on public.reports (updated_at desc);

create table public.report_documents (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  kind public.document_kind not null,
  storage_path text not null unique,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);
comment on table public.report_documents is 'Files (narratives, financials) attached to a report; bytes live in Storage bucket report-files.';
create index report_documents_report_id_idx on public.report_documents (report_id);
create index report_documents_uploaded_by_idx on public.report_documents (uploaded_by);

create table public.report_status_events (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.reports (id) on delete cascade,
  from_status public.report_status,
  to_status public.report_status not null,
  comment text,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.report_status_events is 'Append-only audit trail of every status change, written only by the workflow RPCs.';
create index report_status_events_report_id_idx on public.report_status_events (report_id, created_at);
create index report_status_events_actor_id_idx on public.report_status_events (actor_id);
create index report_status_events_created_at_idx on public.report_status_events (created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger reports_touch_updated_at
before update on public.reports
for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Profile creation from auth.users
--
-- Role and organization are read from raw_app_meta_data, which only the
-- service role can set (never from user-editable user_metadata). The
-- admin-create-user Edge Function and the seed script set it.
-- ---------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role, organization_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_app_meta_data ->> 'full_name', ''),
    coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'partner'),
    nullif(new.raw_app_meta_data ->> 'organization_id', '')::uuid
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Helpers used by RLS policies and RPCs.
-- security definer so they can read profiles without recursing through RLS.
-- They live in the private schema, so they are not callable over the Data API.
-- ---------------------------------------------------------------------------
create function private.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create function private.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select organization_id from public.profiles where id = (select auth.uid());
$$;

create function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select role in ('staff', 'admin') from public.profiles where id = (select auth.uid())),
    false
  );
$$;

revoke all on function private.current_app_role() from public, anon;
revoke all on function private.current_org_id() from public, anon;
revoke all on function private.is_staff() from public, anon;
revoke all on function private.handle_new_user() from public, anon, authenticated;
revoke all on function private.touch_updated_at() from public, anon, authenticated;
grant execute on function private.current_app_role() to authenticated;
grant execute on function private.current_org_id() to authenticated;
grant execute on function private.is_staff() to authenticated;

-- ---------------------------------------------------------------------------
-- Table privileges: start from nothing, then grant only what clients need.
-- anon gets no access at all (there is no public data in JEVA).
-- ---------------------------------------------------------------------------
revoke all on public.organizations, public.profiles, public.reports,
  public.report_documents, public.report_status_events from anon, authenticated;

grant select on public.organizations to authenticated;
grant select on public.profiles to authenticated;
grant select on public.reports to authenticated;               -- writes only via RPCs
grant select on public.report_status_events to authenticated;  -- writes only via RPCs
grant select, insert, delete on public.report_documents to authenticated; -- guarded by RLS
