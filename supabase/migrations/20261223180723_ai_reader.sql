-- ai_reader: the login the Agent's SQL runs as.
--
-- The Agent (supabase/functions/agent) lets a language model write SQL, so what that
-- SQL can do is decided here, by Postgres, and not by the prompt:
--   * SELECT only, and only on the columns listed below
--   * no emails, no storage paths, no auth/storage/private schemas, no chat tables
--   * no membership in any other role, so SET ROLE has nowhere to go
--
-- The function logs in as this role. It never connects as postgres and switches down,
-- because SQL could then switch back up.
--
-- There is no password yet, so nobody can log in until one is set (see README, "Agent").

create role ai_reader with
  login nocreatedb nocreaterole noinherit
  connection limit 10;

-- Defaults for a session. The function also sets these for every query, because SQL
-- can change its own session's settings.
alter role ai_reader set default_transaction_read_only = on;
alter role ai_reader set statement_timeout = '5s';
alter role ai_reader set idle_in_transaction_session_timeout = '15s';
alter role ai_reader set search_path = public;

grant usage on schema public to ai_reader;

grant select on public.organizations to ai_reader;
grant select on public.reports to ai_reader;
grant select on public.report_sections to ai_reader;
grant select on public.report_status_events to ai_reader;
grant select on public.report_status_counts, public.report_turnaround to ai_reader;

-- Column by column: everything except profiles.email and report_documents.storage_path.
grant select (id, full_name, role, organization_id, created_at)
  on public.profiles to ai_reader;
grant select (id, report_id, kind, file_name, mime_type, size_bytes, uploaded_by, created_at)
  on public.report_documents to ai_reader;

-- RLS: only admins can reach the Agent, and admins already see every row.
create policy "Agent reads all organizations" on public.organizations for select to ai_reader using (true);
create policy "Agent reads all profiles" on public.profiles for select to ai_reader using (true);
create policy "Agent reads all reports" on public.reports for select to ai_reader using (true);
create policy "Agent reads all report text" on public.report_sections for select to ai_reader using (true);
create policy "Agent reads all document details" on public.report_documents for select to ai_reader using (true);
create policy "Agent reads all status history" on public.report_status_events for select to ai_reader using (true);
