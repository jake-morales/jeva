-- Report text: the sections a partner writes in JEVA, next to the attached files.
--
-- The form saves on the partner's device first and syncs here every few seconds.
-- Each section has a version. A save names the version it was based on, so an old
-- copy of the form (another computer that was offline) cannot overwrite newer text.

create type public.report_section as enum ('summary', 'results', 'next_steps');

create table public.report_sections (
  report_id uuid not null references public.reports (id) on delete cascade,
  section public.report_section not null,
  body text not null check (char_length(body) <= 20000),
  version integer not null default 1,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (report_id, section)
);
comment on table public.report_sections is 'Text a partner writes in the report form. Written only by save_report_section.';
create index report_sections_updated_by_idx on public.report_sections (updated_by);

alter table public.report_sections enable row level security;

create policy "Report text follows report visibility"
on public.report_sections for select
to authenticated
using (
  (select private.is_staff())
  or exists (
    select 1 from public.reports r
    where r.id = report_id
      and r.organization_id = (select private.current_org_id())
  )
);

revoke all on public.report_sections from anon, authenticated;
grant select on public.report_sections to authenticated; -- writes only via the RPC

-- ---------------------------------------------------------------------------
-- save_report_section: partner, while the report is submitting
--
-- p_base_version is the version the text was based on (0 when nothing is saved yet).
-- Saving text that is already stored succeeds whatever the base version, so a client
-- that never got the reply to a save can safely send the same save again.
-- ---------------------------------------------------------------------------
create function public.save_report_section(
  p_report_id uuid,
  p_section public.report_section,
  p_body text,
  p_base_version integer
)
returns public.report_sections
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.profiles := private.require_profile();
  v_report public.reports;
  v_row public.report_sections;
begin
  if v_caller.role <> 'partner' then
    raise exception 'Only partners can write reports' using errcode = '42501';
  end if;

  -- locks the report, so saves and submit_report run one at a time
  v_report := private.lock_report(p_report_id, v_caller);

  if v_report.status <> 'submitting' then
    raise exception 'Cannot edit a report that is %', v_report.status using errcode = 'P0001';
  end if;

  if p_body is null or char_length(p_body) > 20000 then
    raise exception 'Section text must be 20000 characters or fewer' using errcode = '22023';
  end if;

  select * into v_row
    from public.report_sections
   where report_id = p_report_id and section = p_section;

  if v_row.body = p_body then
    return v_row;
  end if;

  if coalesce(v_row.version, 0) is distinct from p_base_version then
    -- PostgREST answers PT409 as HTTP 409 Conflict
    raise exception 'This section has newer text' using errcode = 'PT409';
  end if;

  insert into public.report_sections as s (report_id, section, body, updated_by)
  values (p_report_id, p_section, p_body, v_caller.id)
  on conflict (report_id, section) do update
     set body = excluded.body,
         version = s.version + 1,
         updated_by = excluded.updated_by,
         updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.save_report_section(uuid, public.report_section, text, integer) from public, anon;
grant execute on function public.save_report_section(uuid, public.report_section, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- submit_report: now also requires every section to be filled in
-- ---------------------------------------------------------------------------
create or replace function public.submit_report(p_report_id uuid)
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

  if exists (
    select 1
      from unnest(enum_range(null::public.report_section)) as needed (section)
     where not exists (
       select 1 from public.report_sections s
        where s.report_id = p_report_id
          and s.section = needed.section
          and s.body ~ '\S'
     )
  ) then
    raise exception 'Fill in every section before submitting' using errcode = 'P0001';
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
