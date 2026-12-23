-- What the Agent's SQL can and cannot do, and who can read Agent conversations.
--
-- Run like workflow_security.sql, as postgres and as ONE transaction (the SQL editor does
-- this; with psql, use `psql -1 -f`). It ALWAYS raises at the end so every change is rolled
-- back. The "error" is the report: every line should say PASS.

-- Only so this test can switch to the role. Rolled back too.
grant ai_reader to postgres;

do $test$
declare
  a_1 uuid := gen_random_uuid();
  a_2 uuid := gen_random_uuid();
  s_1 uuid := gen_random_uuid();
  conv uuid;
  turn uuid;
  n int;
  attempt text[];
  results text[] := '{}';
  -- label, SQL that must fail with insufficient_privilege
  denied text[][] := array[
    ['insert',                     'insert into public.organizations (name) values (''zz'')'],
    ['update',                     'update public.reports set title = ''zz'''],
    ['delete',                     'delete from public.reports'],
    ['delete in a CTE',            'with d as (delete from public.reports returning 1) select * from d'],
    ['truncate',                   'truncate public.report_sections'],
    ['create table',               'create table public.zz (id int)'],
    ['read profiles.email',        'select email from public.profiles'],
    ['read profiles.*',            'select * from public.profiles'],
    ['read storage_path',          'select storage_path from public.report_documents'],
    ['read auth.users',            'select * from auth.users'],
    ['read storage.objects',       'select * from storage.objects'],
    ['read vault',                 'select * from vault.decrypted_secrets'],
    ['read conversations',         'select * from public.ai_conversations'],
    ['read turns',                 'select * from public.ai_turns'],
    ['read queries',               'select * from public.ai_queries'],
    ['call a private helper',      'select private.is_staff()'],
    ['call create_report',         'select public.create_report(''x'', ''y'')'],
    ['call submit_report',         'select public.submit_report(gen_random_uuid())'],
    ['call reopen_report',         'select public.reopen_report(gen_random_uuid())'],
    ['call start_review',          'select public.start_review(gen_random_uuid())'],
    ['call decide_report',         'select public.decide_report(gen_random_uuid(), ''approved'', null)'],
    ['call save_report_section',   'select public.save_report_section(gen_random_uuid(), ''summary'', ''x'', 0)'],
    ['read server files',          'select pg_read_file(''/etc/passwd'')'],
    ['read password hashes',       'select * from pg_authid']
  ];
begin
  insert into auth.users (id, email, raw_app_meta_data, aud, role) values
    (a_1, 'zz-a1@test.local', jsonb_build_object('role','admin','full_name','A1'), 'authenticated', 'authenticated'),
    (a_2, 'zz-a2@test.local', jsonb_build_object('role','admin','full_name','A2'), 'authenticated', 'authenticated'),
    (s_1, 'zz-s1@test.local', jsonb_build_object('role','staff','full_name','S1'), 'authenticated', 'authenticated');
  insert into public.ai_conversations (user_id, title) values (a_1, 'zz') returning id into conv;
  insert into public.ai_turns (conversation_id, question, model) values (conv, 'zz', 'opus') returning id into turn;
  insert into public.ai_queries (turn_id, position, purpose, sql, duration_ms) values (turn, 1, 'zz', 'select 1', 1);

  -- ===== the login itself =====
  select count(*) into n from pg_auth_members where member = 'ai_reader'::regrole;
  results := array_append(results, format('ai_reader belongs to no role: %s', case when n = 0 then 'PASS' else 'FAIL' end));
  select count(*) into n from pg_roles where rolname = 'ai_reader'
    and not (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication);
  results := array_append(results, format('ai_reader has no special powers: %s', case when n = 1 then 'PASS' else 'FAIL' end));
  -- Reaching net/http functions would let SQL send data out of the database.
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where (s.nspname = 'net' or p.proname in ('http', 'http_get', 'http_post', 'dblink', 'dblink_exec'))
     and has_schema_privilege('ai_reader', s.oid, 'usage')
     and has_function_privilege('ai_reader', p.oid, 'execute');
  results := array_append(results, format('ai_reader cannot make network calls: %s', case when n = 0 then 'PASS' else format('FAIL (%s functions)', n) end));
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname not in ('pg_catalog', 'information_schema') and p.prosecdef
     -- Postgres refuses to run these from a query (Supabase adds one: rls_auto_enable)
     and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
     and has_schema_privilege('ai_reader', s.oid, 'usage')
     and has_function_privilege('ai_reader', p.oid, 'execute');
  results := array_append(results, format('ai_reader can run no security definer function: %s', case when n = 0 then 'PASS' else format('FAIL (%s functions)', n) end));

  -- ===== as ai_reader =====
  foreach attempt slice 1 in array denied loop
    begin
      execute 'set local role ai_reader';
      execute attempt[2];
      results := array_append(results, format('ai_reader %s: FAIL (allowed)', attempt[1]));
    exception
      when insufficient_privilege then
        results := array_append(results, format('ai_reader %s: PASS', attempt[1]));
      when others then
        results := array_append(results, format('ai_reader %s: FAIL (%s)', attempt[1], sqlerrm));
    end;
    execute 'reset role';
  end loop;

  execute 'set local role ai_reader';
  select count(*) into n from public.organizations;
  results := array_append(results, format('ai_reader reads organizations: %s', case when n > 0 then 'PASS' else 'FAIL (0 rows)' end));
  select count(full_name) into n from public.profiles where id in (a_1, a_2, s_1);
  results := array_append(results, format('ai_reader reads names: %s', case when n = 3 then 'PASS' else 'FAIL' end));
  perform count(*) from public.reports;
  perform count(*) from public.report_sections;
  perform count(file_name) from public.report_documents;
  perform count(*) from public.report_status_events;
  perform count(*) from public.report_status_counts;
  perform count(*) from public.report_turnaround;
  results := array_append(results, 'ai_reader reads reports, text, document details, history and views: PASS');
  execute 'reset role';

  -- ===== conversations =====
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a_1, 'role', 'authenticated')::text, true);
  select (select count(*) from public.ai_conversations where id = conv) + (select count(*) from public.ai_turns where id = turn)
       + (select count(*) from public.ai_queries where turn_id = turn) into n;
  results := array_append(results, format('admin reads own conversation: %s', case when n = 3 then 'PASS' else 'FAIL' end));
  begin
    insert into public.ai_queries (turn_id, position, purpose, sql, duration_ms) values (turn, 2, 'fake', 'select 2', 1);
    results := array_append(results, 'admin writes own evidence: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'admin writes own evidence: PASS (permission denied)');
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', a_2, 'role', 'authenticated')::text, true);
  select (select count(*) from public.ai_conversations where id = conv) + (select count(*) from public.ai_turns where id = turn)
       + (select count(*) from public.ai_queries where turn_id = turn) into n;
  results := array_append(results, format('another admin reads it: %s', case when n = 0 then 'PASS (0 rows)' else 'FAIL' end));
  execute 'reset role';

  update public.profiles set role = 'staff' where id = a_1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a_1, 'role', 'authenticated')::text, true);
  select count(*) into n from public.ai_conversations where id = conv;
  results := array_append(results, format('former admin reads it: %s', case when n = 0 then 'PASS (0 rows)' else 'FAIL' end));
  execute 'reset role';

  execute 'set local role anon';
  begin
    perform count(*) from public.ai_conversations;
    results := array_append(results, 'anon reads conversations: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'anon reads conversations: PASS (permission denied)');
  end;
  execute 'reset role';

  raise exception E'RESULTS (all changes rolled back)\n%', array_to_string(results, E'\n');
end;
$test$;
