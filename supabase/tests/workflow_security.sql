-- Workflow + RLS security checks for JEVA.
--
-- Run against any JEVA database (SQL editor, psql, or the Supabase MCP execute_sql).
-- It creates throwaway orgs/users, acts as each role by switching to the
-- `authenticated` / `anon` Postgres roles with forged JWT claims, then ALWAYS
-- raises at the end so every change is rolled back. The "error" message is the
-- report: every line should say PASS.

do $test$
declare
  org_a uuid := gen_random_uuid();
  org_b uuid := gen_random_uuid();
  p_a uuid := gen_random_uuid();
  p_b uuid := gen_random_uuid();
  s_1 uuid := gen_random_uuid();
  r_a uuid;
  n int;
  sec public.report_sections;
  results text[] := '{}';
begin
  -- setup (as the migration owner)
  insert into public.organizations (id, name) values (org_a, 'zz test A'), (org_b, 'zz test B');
  insert into auth.users (id, email, raw_app_meta_data, aud, role) values
    (p_a, 'zz-pa@test.local', jsonb_build_object('role','partner','organization_id',org_a,'full_name','PA'), 'authenticated', 'authenticated'),
    (p_b, 'zz-pb@test.local', jsonb_build_object('role','partner','organization_id',org_b,'full_name','PB'), 'authenticated', 'authenticated'),
    (s_1, 'zz-s@test.local',  jsonb_build_object('role','staff','full_name','S'), 'authenticated', 'authenticated');
  select count(*) into n from public.profiles where id in (p_a, p_b, s_1);
  results := array_append(results, format('profiles created by trigger: %s (expect 3)', n));

  -- ===== partner A =====
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', p_a, 'role', 'authenticated')::text, true);

  r_a := public.create_report('Q4 report', '2026 Q4');
  results := array_append(results, format('partner create_report: %s', case when r_a is not null then 'PASS' else 'FAIL' end));

  begin
    update public.reports set status = 'approved' where id = r_a;
    results := array_append(results, 'partner direct UPDATE status: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'partner direct UPDATE status: PASS (permission denied)');
  end;

  -- report text
  sec := public.save_report_section(r_a, 'summary', 'First', 0);
  results := array_append(results, format('partner saves a section: %s', case when sec.version = 1 then 'PASS' else 'FAIL' end));
  sec := public.save_report_section(r_a, 'summary', 'Second', 1);
  results := array_append(results, format('partner updates a section: %s', case when sec.version = 2 then 'PASS' else 'FAIL' end));
  sec := public.save_report_section(r_a, 'summary', 'Second', 1);
  results := array_append(results, format('repeated save is harmless: %s', case when sec.version = 2 then 'PASS' else 'FAIL' end));
  begin
    perform public.save_report_section(r_a, 'summary', 'Stale', 1);
    results := array_append(results, 'save based on old version: FAIL (allowed)');
  exception when sqlstate 'PT409' then
    results := array_append(results, format('save based on old version: PASS (%s)', sqlerrm));
  end;
  begin
    perform public.save_report_section(r_a, 'results', 'No base', null);
    results := array_append(results, 'save without a base version: FAIL (allowed)');
  exception when sqlstate 'PT409' then
    results := array_append(results, 'save without a base version: PASS');
  end;
  begin
    update public.report_sections set body = 'x' where report_id = r_a;
    results := array_append(results, 'partner direct UPDATE section: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'partner direct UPDATE section: PASS (permission denied)');
  end;
  perform public.save_report_section(r_a, 'results', E' \n ', 0);
  perform public.save_report_section(r_a, 'next_steps', 'Next', 0);
  begin
    perform public.submit_report(r_a);
    results := array_append(results, 'submit with a blank section: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('submit with a blank section: %s (%s)', case when sqlerrm like 'Fill in%' then 'PASS' else 'FAIL' end, sqlerrm));
  end;
  perform public.save_report_section(r_a, 'results', 'Results', 1);

  begin
    insert into public.report_documents (report_id, kind, storage_path, file_name)
    values (r_a, 'narrative', org_a || '/' || r_a || '/narrative/n.docx', 'n.docx');
    perform public.submit_report(r_a);
    results := array_append(results, 'submit without financial: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('submit without financial: PASS (%s)', sqlerrm));
  end;
  insert into public.report_documents (report_id, kind, storage_path, file_name) values
    (r_a, 'narrative', org_a || '/' || r_a || '/narrative/n.docx', 'n.docx'),
    (r_a, 'financial', org_a || '/' || r_a || '/financial/f.xlsx', 'f.xlsx');
  results := array_append(results, 'partner add docs to draft (RLS insert): PASS');
  perform public.submit_report(r_a);
  results := array_append(results, 'partner submit with text and both docs: PASS');

  begin
    perform public.save_report_section(r_a, 'summary', 'Late', 2);
    results := array_append(results, 'partner save after submit: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('partner save after submit: PASS (%s)', sqlerrm));
  end;

  begin
    insert into public.report_documents (report_id, kind, storage_path, file_name)
    values (r_a, 'narrative', org_a || '/' || r_a || '/narrative/late.docx', 'late.docx');
    results := array_append(results, 'partner add doc after submit: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'partner add doc after submit: PASS (RLS blocked)');
  end;

  begin
    perform public.decide_report(r_a, 'approved', null);
    results := array_append(results, 'partner decide_report: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('partner decide_report: PASS (%s)', sqlerrm));
  end;

  -- ===== partner B (other organization) =====
  perform set_config('request.jwt.claims', json_build_object('sub', p_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.reports where id = r_a;
  results := array_append(results, format('other-org partner sees report: %s', case when n = 0 then 'PASS (0 rows)' else 'FAIL' end));
  select count(*) into n from public.report_documents where report_id = r_a;
  results := array_append(results, format('other-org partner sees documents: %s', case when n = 0 then 'PASS (0 rows)' else 'FAIL' end));
  select count(*) into n from public.report_status_events where report_id = r_a;
  results := array_append(results, format('other-org partner sees history: %s', case when n = 0 then 'PASS (0 rows)' else 'FAIL' end));
  select count(*) into n from public.report_sections where report_id = r_a;
  results := array_append(results, format('other-org partner sees text: %s', case when n = 0 then 'PASS (0 rows)' else 'FAIL' end));
  begin
    perform public.save_report_section(r_a, 'summary', 'Intruder', 2);
    results := array_append(results, 'other-org partner saves text: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('other-org partner saves text: %s (%s)', case when sqlerrm = 'Report not found' then 'PASS' else 'FAIL' end, sqlerrm));
  end;
  begin
    perform public.submit_report(r_a);
    results := array_append(results, 'other-org partner submit: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('other-org partner submit: PASS (%s)', sqlerrm));
  end;

  -- ===== staff =====
  perform set_config('request.jwt.claims', json_build_object('sub', s_1, 'role', 'authenticated')::text, true);
  select count(*) into n from public.reports where id = r_a;
  results := array_append(results, format('staff sees report: %s', case when n = 1 then 'PASS' else 'FAIL' end));
  select count(*) into n from public.report_sections where report_id = r_a;
  results := array_append(results, format('staff sees text: %s', case when n = 3 then 'PASS' else 'FAIL' end));
  begin
    perform public.save_report_section(r_a, 'summary', 'Staff edit', 2);
    results := array_append(results, 'staff saves text: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, format('staff saves text: PASS (%s)', sqlerrm));
  end;

  begin
    perform public.decide_report(r_a, 'approved', null);
    results := array_append(results, 'staff decide before start_review: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('staff decide before start_review: PASS (%s)', sqlerrm));
  end;

  begin
    update public.reports set status = 'approved' where id = r_a;
    results := array_append(results, 'staff direct UPDATE status: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'staff direct UPDATE status: PASS (permission denied)');
  end;

  begin
    perform public.create_report('x', 'y');
    results := array_append(results, 'staff create_report: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('staff create_report: PASS (%s)', sqlerrm));
  end;

  perform public.start_review(r_a);
  results := array_append(results, 'staff start_review: PASS');

  begin
    perform public.decide_report(r_a, 'changes_requested', '  ');
    results := array_append(results, 'changes_requested without comment: FAIL (allowed)');
  exception when others then
    results := array_append(results, format('changes_requested without comment: PASS (%s)', sqlerrm));
  end;

  perform public.decide_report(r_a, 'changes_requested', 'Please add the Q4 budget variance notes.');
  results := array_append(results, 'staff changes_requested with comment: PASS');

  -- ===== partner A reopens and resubmits =====
  perform set_config('request.jwt.claims', json_build_object('sub', p_a, 'role', 'authenticated')::text, true);
  perform public.reopen_report(r_a);
  perform public.submit_report(r_a);
  results := array_append(results, 'partner reopen + resubmit: PASS');

  select count(*) into n from public.report_status_events where report_id = r_a;
  results := array_append(results, format('history rows: %s (expect 6)', n));

  -- ===== anon =====
  execute 'reset role';
  execute 'set local role anon';
  begin
    select count(*) into n from public.reports;
    results := array_append(results, 'anon read reports: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'anon read reports: PASS (permission denied)');
  end;
  begin
    perform public.create_report('x', 'y');
    results := array_append(results, 'anon create_report: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'anon create_report: PASS (permission denied)');
  end;
  begin
    select count(*) into n from public.report_sections;
    results := array_append(results, 'anon read text: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'anon read text: PASS (permission denied)');
  end;
  begin
    perform public.save_report_section(r_a, 'summary', 'x', 2);
    results := array_append(results, 'anon saves text: FAIL (allowed)');
  exception when insufficient_privilege then
    results := array_append(results, 'anon saves text: PASS (permission denied)');
  end;
  execute 'reset role';

  raise exception E'TEST RESULTS (rolled back)\n%', array_to_string(results, E'\n');
end
$test$;
