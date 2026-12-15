-- Row Level Security: who can READ what (plus the RLS-guarded document writes).
--
--   partner     -> their own organization's rows only
--   staff/admin -> everything
--
-- Report status never changes through a policy: clients have no UPDATE grant
-- on reports at all; see the workflow_rpcs migration.

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.report_documents enable row level security;
alter table public.report_status_events enable row level security;

-- organizations ------------------------------------------------------------
create policy "Staff see all organizations; partners see their own"
on public.organizations for select
to authenticated
using (
  (select private.is_staff())
  or id = (select private.current_org_id())
);

-- profiles -----------------------------------------------------------------
-- Partners can see themselves, colleagues in their org, and staff/admin
-- (so reviewer names show on the status timeline).
create policy "Profiles visible to self, same org, and staff"
on public.profiles for select
to authenticated
using (
  id = (select auth.uid())
  or (select private.is_staff())
  or role in ('staff', 'admin')
  or organization_id = (select private.current_org_id())
);

-- reports ------------------------------------------------------------------
create policy "Staff see all reports; partners see their organization's"
on public.reports for select
to authenticated
using (
  (select private.is_staff())
  or organization_id = (select private.current_org_id())
);

-- report_status_events -----------------------------------------------------
create policy "Status history follows report visibility"
on public.report_status_events for select
to authenticated
using (
  (select private.is_staff())
  or exists (
    select 1 from public.reports r
    where r.id = report_id
      and r.organization_id = (select private.current_org_id())
  )
);

-- report_documents ---------------------------------------------------------
create policy "Documents follow report visibility"
on public.report_documents for select
to authenticated
using (
  (select private.is_staff())
  or exists (
    select 1 from public.reports r
    where r.id = report_id
      and r.organization_id = (select private.current_org_id())
  )
);

-- Partners attach files only to their org's reports, and only while drafting.
create policy "Partners add documents to their drafts"
on public.report_documents for insert
to authenticated
with check (
  uploaded_by = (select auth.uid())
  and (select private.current_app_role()) = 'partner'
  and exists (
    select 1 from public.reports r
    where r.id = report_id
      and r.organization_id = (select private.current_org_id())
      and r.status = 'submitting'
  )
);

create policy "Partners remove documents from their drafts"
on public.report_documents for delete
to authenticated
using (
  (select private.current_app_role()) = 'partner'
  and exists (
    select 1 from public.reports r
    where r.id = report_id
      and r.organization_id = (select private.current_org_id())
      and r.status = 'submitting'
  )
);
