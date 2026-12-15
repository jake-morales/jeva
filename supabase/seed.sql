-- Demo partner organizations. These are fictional eye-care programs; any resemblance
-- to real organizations is unintended.
-- Users and reports are created by scripts/seed-demo.ts through the Auth admin API and
-- the workflow RPCs, so the demo data carries a real status history.

insert into public.organizations (id, name, country) values
  ('0b5a6d1e-1111-4c2a-9a01-000000000001', 'Himalaya Sight Collective', 'Nepal'),
  ('0b5a6d1e-2222-4c2a-9a01-000000000002', 'Kaveri Vision Trust', 'India'),
  ('0b5a6d1e-3333-4c2a-9a01-000000000003', 'Lago Claro Eye Clinic', 'Guatemala')
on conflict (id) do update set name = excluded.name, country = excluded.country;
