-- Stamp updated_at automatically, unless the writer set it explicitly.
-- Only the workflow RPCs and the service role can write reports (client writes are revoked),
-- so an explicit value comes from trusted code (e.g. the demo seed backdating history).
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
