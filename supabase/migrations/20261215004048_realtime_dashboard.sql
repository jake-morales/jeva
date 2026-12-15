-- Realtime + dashboard views.

-- Broadcast row changes so dashboards and lists update live.
-- Realtime respects RLS, so partners only receive their own org's changes.
alter publication supabase_realtime add table public.reports;
alter publication supabase_realtime add table public.report_status_events;

-- Counts per status (and per organization). security_invoker keeps RLS in force.
create view public.report_status_counts
with (security_invoker = true)
as
select
  r.organization_id,
  o.name as organization_name,
  r.status,
  count(*)::int as report_count
from public.reports r
join public.organizations o on o.id = r.organization_id
group by r.organization_id, o.name, r.status;

comment on view public.report_status_counts is 'Report counts by organization and status for the staff dashboard.';

-- Review turnaround: time from submission to decision, per decided report.
create view public.report_turnaround
with (security_invoker = true)
as
select
  r.id as report_id,
  r.organization_id,
  r.status,
  r.submitted_at,
  r.decided_at,
  extract(epoch from (r.decided_at - r.submitted_at)) / 3600.0 as hours_to_decision
from public.reports r
where r.submitted_at is not null
  and r.decided_at is not null;

comment on view public.report_turnaround is 'Hours from submission to decision for decided reports.';

revoke all on public.report_status_counts, public.report_turnaround from anon, authenticated;
grant select on public.report_status_counts, public.report_turnaround to authenticated;
