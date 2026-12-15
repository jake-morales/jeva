-- Workflow RPCs: the only way a report is created or changes status.
--
-- Each function is an explicit, API-style endpoint:
--   1. who is calling (auth.uid + role + org)
--   2. is this transition allowed from the current status
--   3. update the report and append to report_status_events in one transaction
--
-- They are SECURITY DEFINER because clients have no INSERT/UPDATE grant on
-- reports or report_status_events. Every function checks the caller itself,
-- uses an empty search_path, and is executable by `authenticated` only.
-- Frontend: supabase.rpc('decide_report', { p_report_id, p_decision, p_comment })

-- ---------------------------------------------------------------------------
-- Internal helpers (private schema, not exposed)
-- ---------------------------------------------------------------------------

-- Returns the caller's profile or raises if not signed in / no profile.
create function private.require_profile()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  select * into v_profile from public.profiles where id = (select auth.uid());
  if not found then
    raise exception 'No JEVA profile for this account' using errcode = '42501';
  end if;

  return v_profile;
end;
$$;

-- Locks the report row and returns it, or raises if the caller can't see it.
create function private.lock_report(p_report_id uuid, p_caller public.profiles)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.reports;
begin
  select * into v_report from public.reports where id = p_report_id for update;

  if not found
     or (p_caller.role = 'partner' and v_report.organization_id <> p_caller.organization_id) then
    -- same message either way so partners can't probe other orgs' report ids
    raise exception 'Report not found' using errcode = 'P0002';
  end if;

  return v_report;
end;
$$;

create function private.log_status_change(
  p_report_id uuid,
  p_from public.report_status,
  p_to public.report_status,
  p_actor uuid,
  p_comment text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.report_status_events (report_id, from_status, to_status, actor_id, comment)
  values (p_report_id, p_from, p_to, p_actor, nullif(btrim(p_comment), ''));
$$;

revoke all on function private.require_profile() from public, anon, authenticated;
revoke all on function private.lock_report(uuid, public.profiles) from public, anon, authenticated;
revoke all on function private.log_status_change(uuid, public.report_status, public.report_status, uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_report: partner starts a new draft for their organization
-- ---------------------------------------------------------------------------
create function public.create_report(p_title text, p_reporting_period text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.profiles := private.require_profile();
  v_report_id uuid;
begin
  if v_caller.role <> 'partner' then
    raise exception 'Only partners can create reports' using errcode = '42501';
  end if;

  insert into public.reports (organization_id, title, reporting_period, created_by)
  values (v_caller.organization_id, btrim(p_title), btrim(p_reporting_period), v_caller.id)
  returning id into v_report_id;

  perform private.log_status_change(v_report_id, null, 'submitting', v_caller.id, null);
  return v_report_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_report: partner, submitting -> submitted
-- Requires at least one narrative and one financial document.
-- ---------------------------------------------------------------------------
create function public.submit_report(p_report_id uuid)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.profiles := private.require_profile();
  v_report public.reports;
begin
  if v_caller.role <> 'partner' then
    raise exception 'Only partners can submit reports' using errcode = '42501';
  end if;

  v_report := private.lock_report(p_report_id, v_caller);

  if v_report.status <> 'submitting' then
    raise exception 'Cannot submit a report that is %', v_report.status using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.report_documents where report_id = p_report_id and kind = 'narrative') then
    raise exception 'Attach a narrative document before submitting' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.report_documents where report_id = p_report_id and kind = 'financial') then
    raise exception 'Attach a financial report before submitting' using errcode = 'P0001';
  end if;

  update public.reports
     set status = 'submitted', submitted_at = now()
   where id = p_report_id
  returning * into v_report;

  perform private.log_status_change(p_report_id, 'submitting', 'submitted', v_caller.id, null);
  return v_report;
end;
$$;

-- ---------------------------------------------------------------------------
-- reopen_report: partner, changes_requested -> submitting
-- ---------------------------------------------------------------------------
create function public.reopen_report(p_report_id uuid)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.profiles := private.require_profile();
  v_report public.reports;
begin
  if v_caller.role <> 'partner' then
    raise exception 'Only partners can reopen reports' using errcode = '42501';
  end if;

  v_report := private.lock_report(p_report_id, v_caller);

  if v_report.status <> 'changes_requested' then
    raise exception 'Only reports with changes requested can be reopened (this one is %)', v_report.status
      using errcode = 'P0001';
  end if;

  update public.reports
     set status = 'submitting', decided_at = null
   where id = p_report_id
  returning * into v_report;

  perform private.log_status_change(p_report_id, 'changes_requested', 'submitting', v_caller.id, null);
  return v_report;
end;
$$;

-- ---------------------------------------------------------------------------
-- start_review: staff/admin, submitted -> under_review
-- ---------------------------------------------------------------------------
create function public.start_review(p_report_id uuid)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.profiles := private.require_profile();
  v_report public.reports;
begin
  if v_caller.role not in ('staff', 'admin') then
    raise exception 'Only staff can review reports' using errcode = '42501';
  end if;

  v_report := private.lock_report(p_report_id, v_caller);

  if v_report.status <> 'submitted' then
    raise exception 'Cannot start review on a report that is %', v_report.status using errcode = 'P0001';
  end if;

  update public.reports
     set status = 'under_review', reviewed_by = v_caller.id
   where id = p_report_id
  returning * into v_report;

  perform private.log_status_change(p_report_id, 'submitted', 'under_review', v_caller.id, null);
  return v_report;
end;
$$;

-- ---------------------------------------------------------------------------
-- decide_report: staff/admin, under_review -> approved | rejected | changes_requested
-- A comment is required for rejected and changes_requested.
-- ---------------------------------------------------------------------------
create function public.decide_report(
  p_report_id uuid,
  p_decision public.report_status,
  p_comment text default null
)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.profiles := private.require_profile();
  v_report public.reports;
begin
  if v_caller.role not in ('staff', 'admin') then
    raise exception 'Only staff can decide on reports' using errcode = '42501';
  end if;

  if p_decision not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'Decision must be approved, rejected or changes_requested' using errcode = '22023';
  end if;

  if p_decision in ('rejected', 'changes_requested') and coalesce(btrim(p_comment), '') = '' then
    raise exception 'Add a comment explaining the decision' using errcode = '22023';
  end if;

  v_report := private.lock_report(p_report_id, v_caller);

  if v_report.status <> 'under_review' then
    raise exception 'Start the review before deciding (report is %)', v_report.status using errcode = 'P0001';
  end if;

  update public.reports
     set status = p_decision, reviewed_by = v_caller.id, decided_at = now()
   where id = p_report_id
  returning * into v_report;

  perform private.log_status_change(p_report_id, 'under_review', p_decision, v_caller.id, p_comment);
  return v_report;
end;
$$;

-- ---------------------------------------------------------------------------
-- Only signed-in users may call the endpoints (each checks role itself).
-- ---------------------------------------------------------------------------
revoke all on function public.create_report(text, text) from public, anon;
revoke all on function public.submit_report(uuid) from public, anon;
revoke all on function public.reopen_report(uuid) from public, anon;
revoke all on function public.start_review(uuid) from public, anon;
revoke all on function public.decide_report(uuid, public.report_status, text) from public, anon;

grant execute on function public.create_report(text, text) to authenticated;
grant execute on function public.submit_report(uuid) to authenticated;
grant execute on function public.reopen_report(uuid) to authenticated;
grant execute on function public.start_review(uuid) to authenticated;
grant execute on function public.decide_report(uuid, public.report_status, text) to authenticated;
