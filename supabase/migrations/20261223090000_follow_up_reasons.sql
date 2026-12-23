-- Why a report was sent back for changes, so the dashboard can rank the reasons.
-- The reviewer's comment stays the full explanation; these are the categories behind it.

create type public.follow_up_reason as enum (
  'narrative_detail',
  'financial_totals',
  'results_numbers',
  'wrong_period',
  'next_steps_unclear'
);

alter table public.report_status_events
  add column follow_up_reasons public.follow_up_reason[] not null default '{}',
  add constraint report_status_events_reasons_need_follow_up
    check (follow_up_reasons = '{}' or to_status = 'changes_requested');

comment on column public.report_status_events.follow_up_reasons is
  'Categories of what the partner has to fix. Only on changes_requested events; empty when not recorded.';
