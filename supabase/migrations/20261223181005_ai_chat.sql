-- Agent chat: conversations, questions with their answers, and the SQL behind each answer.
--
-- An admin reads only their own conversations. Only the agent Edge Function writes here,
-- with the secret key, so the SQL shown as evidence is always SQL that really ran.

create type public.ai_turn_status as enum (
  'running',
  'answered',
  'unsupported', -- the answer could not be tied to query results
  'failed'
);

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ai_conversations is 'An admin''s conversation with the Agent.';
create index ai_conversations_user_id_idx on public.ai_conversations (user_id, updated_at desc);

create table public.ai_turns (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 2000),
  model text not null,
  status public.ai_turn_status not null default 'running',
  -- [{ "kind": "fact" | "assumption" | "limitation", "text": "...", "queries": [1, 2] }]
  statements jsonb not null default '[]',
  error_code text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
comment on table public.ai_turns is 'One question and its answer. Each fact names the ai_queries.position values that support it.';
create index ai_turns_conversation_id_idx on public.ai_turns (conversation_id, created_at);

create table public.ai_queries (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references public.ai_turns (id) on delete cascade,
  position integer not null,
  purpose text not null,
  sql text not null,
  columns jsonb not null default '[]',
  rows jsonb not null default '[]', -- array of arrays, in column order
  truncated boolean not null default false,
  error text, -- null when the query succeeded
  duration_ms integer not null,
  ran_at timestamptz not null default now(),
  unique (turn_id, position)
);
comment on table public.ai_queries is 'SQL the Agent ran for a turn and what came back, recorded by the server.';

alter table public.ai_conversations enable row level security;
alter table public.ai_turns enable row level security;
alter table public.ai_queries enable row level security;

create policy "Admins see their own conversations"
on public.ai_conversations for select
to authenticated
using (
  user_id = (select auth.uid())
  and (select private.current_app_role()) = 'admin'
);

-- The subqueries below are themselves filtered by the policy above.
create policy "Turns follow their conversation"
on public.ai_turns for select
to authenticated
using (conversation_id in (select id from public.ai_conversations));

create policy "Queries follow their turn"
on public.ai_queries for select
to authenticated
using (turn_id in (select id from public.ai_turns));

revoke all on public.ai_conversations, public.ai_turns, public.ai_queries from anon, authenticated;
grant select on public.ai_conversations, public.ai_turns, public.ai_queries to authenticated;
grant select, insert, update, delete on public.ai_conversations, public.ai_turns, public.ai_queries to service_role;
