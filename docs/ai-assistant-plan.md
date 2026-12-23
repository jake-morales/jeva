# Agent: implementation plan

Status: built (23 December 2026). The database changes, read-only login and `agent` function are on the hosted project. The site isn't released, and no question has been answered by real Claude yet.

## What we're building

An **Agent** tab, visible to admins only. An admin asks a question in plain language. The assistant writes and runs read-only SQL against the JEVA database, then answers with its evidence: the exact queries it ran and the rows they returned.

**Not included:** changing any data, reading the Word or Excel attachments, and access for staff or partners.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| AI provider | Anthropic's Claude API, called directly from a Supabase Edge Function with the official TypeScript SDK | Jake's choice: Claude is more familiar to people. Supabase has no generally available hosted LLM of its own. |
| Models | Claude Opus 5.6 (`claude-opus-5-6`) and Claude Sonnet 5.6 (`claude-sonnet-5-6`), chosen in the tab. Opus is the default. | Anthropic suggests Opus for most work. Sonnet is faster and costs half as much. |
| Claude features | Messages API with a strict `run_query` tool and structured output for the final answer | Gives the server a fixed format to check evidence against. |
| Database access | A separate `ai_reader` Postgres login | Postgres enforces read-only access, so it doesn't depend on the prompt or on checking SQL text. |
| Supabase MCP server | Not used | The function already runs on the backend and can query Postgres directly. MCP would add another service and credential, with broader access than `ai_reader`. |
| Usage limits | No daily question limit | Jake's decision. |
| Evidence | Recorded by the server, not written by the model | The SQL shown is always the SQL that ran. |

## How a question is answered

```
React tab ──question + login token──▶ Edge Function "agent"
                                        1. confirm the caller is an admin
                                        2. Claude ◀──▶ run_query(purpose, sql) as ai_reader
                                        3. check the answer's evidence
React tab ◀──progress, then answer + evidence──
```

## 1. Read-only database access

New migration:

- Create `ai_reader` with no write privileges, no membership in other roles and no RLS bypass.
- Add a SELECT policy for `ai_reader` on each table it may read. Existing policies don't change.
- Set a 5-second statement timeout, read-only transactions by default and a small connection limit.

| Readable | Not readable |
|---|---|
| `organizations`, `reports`, `report_sections`, `report_status_events` | `profiles.email` |
| `report_documents` details (name, kind, size, dates) | `report_documents.storage_path` and file contents |
| `profiles` name, role, organization and created date | `auth`, `storage`, `vault` and `private` schemas |
| `report_status_counts`, `report_turnaround` | The assistant's own chat tables |

Emails are left out because results are sent to Anthropic. The assistant can still identify people by name.

The function connects as `ai_reader` itself. It must not connect as `postgres` and switch roles, because SQL could switch back. Queries go through a protocol that accepts one statement at a time.

**Checked locally:** an Edge Function can connect with this login. Still to confirm on the hosted project, right after the migration.

## 2. Chat storage

- `ai_conversations`: owner, title and dates.
- `ai_turns`: one question with its answer, model, token counts and status.
- `ai_queries`: the evidence for a turn: SQL, purpose, rows and time run.

RLS lets an admin read only their own conversations. Only the Edge Function writes to these tables. They also provide the audit trail.

## 3. Edge Function `agent`

It follows the `admin-create-user` pattern: `withSupabase({ auth: 'user' })`, then a check that `profiles.role` is `admin`.

- **Ask:** runs the loop above and streams progress such as "Counting reports by status". The answer appears once its evidence has been checked.
- **Run again:** takes a saved query's ID and reruns its stored SQL without AI. The browser cannot submit its own SQL.

The server accepts only the two supported models. Their IDs live in one file, so moving to a newer version is a small change.

Brief API failures are retried. If Claude is unavailable, declines a question or returns an answer in the wrong format, the admin sees a clear message instead of a partial answer.

The prompt includes the readable schema, what each status means and the evidence rules. Failed queries go back to the model so it can correct them.

These technical caps stop a single question from looping or timing out. They don't limit how many questions an admin can ask.

| Cap | Starting value |
|---|---|
| Queries per question | 8 |
| Rows returned per query | 100, and 60,000 characters in all, clearly marked when cut off |
| Question length | 2,000 characters |
| Total time per question | 120 seconds (the free plan stops at 150) |

## 4. Evidence rules

The model returns its answer as a list of statements, each naming the queries that support it. Before showing the answer, the server checks that:

1. Every factual statement names at least one query.
2. Each named query ran successfully for this question. Earlier results can be out of date, so a follow-up runs its own queries.

If a check fails, the model gets one chance to fix it. After that, the admin sees "I couldn't support an answer with the data" and the queries that were tried.

The assistant must also:

- State its assumptions, such as "turnaround means submission to decision".
- Say when the data can't answer the question.
- Say when it is quoting a partner's claim. "The report says 400 surgeries" is evidence of what was written, not that it happened.

**Limit of this approach:** the checks prove that the query ran and returned those rows. They can't prove that the query was the right one for the question. Showing the purpose, assumptions and SQL lets the admin judge that.

## 5. The Agent tab

- `/agent` route with `RequireAuth roles={['admin']}`, and a sidebar item for admins only.
- The sidebar item is labelled **Agent**, with Lucide's `Sparkles` icon at the same size as the other sidebar icons.
- Conversation list, message thread, question box and a few example questions.
- Model picker with **Opus 5.6** and **Sonnet 5.6**. Each answer saves and shows the exact version that wrote it.
- Under each answer, **Evidence** shows each query's purpose, SQL, result table and time run, with **Copy SQL** and **Run again**.
- Copied SQL also works in the Supabase SQL editor. Results can differ later because the data is live.
- Answers render as plain text, with no remote images or model-written links. This stops text hidden in a report from sending data elsewhere.
- Interface text in English, Spanish, Nepali and Khmer. The assistant answers in the language of the question.

## 6. Tests

**Database security** (new `supabase/tests/ai_reader_security.sql`): `ai_reader` cannot insert, update, delete, call workflow functions, switch roles, or read emails, storage paths, `auth` or the chat tables.

**Function:** partners, staff and signed-out users are refused. The per-question caps work. Answers without valid evidence are rejected. One admin can't open another's conversation or rerun its queries.

**Answer quality:** about 15 questions with answers worked out separately in SQL, run on both Opus and Sonnet, including:

- Questions the database can't answer.
- A request to change data.
- A test report whose text contains instructions to the assistant.

**In the browser:** the full flow as an admin, the hidden tab as staff and partner, and phone width.

## Build order

1. `ai_reader` migration, security tests and connection check
2. Chat tables
3. Edge Function with evidence checks
4. Agent tab and translations
5. Answer-quality questions, prompt tuning and README update
6. Release

Test against a local Supabase copy first, since the hosted database is the live demo. Applying the migrations, deploying the function and releasing the site each need Jake's go-ahead.

## What Jake needs to do

1. Create a key for JEVA at [platform.claude.com/keys/api-keys](https://platform.claude.com/keys/api-keys). API use is billed to the Claude Console account.
2. Done, according to Jake (not tested yet): add the key as `ANTHROPIC_API_KEY` in Supabase → Edge Functions → Secrets. Don't paste it into chat, and never give it a `VITE_` prefix.
3. After the migration, set a password for `ai_reader` and save the same password as the `AI_READER_PASSWORD` secret. The function builds the connection string itself.

## Known limits

- **Figures in attachments are out of reach.** The live database now has 506 reports with 1,483 text sections (23 December 2026), so the assistant can read what partners wrote. Anything that is only in the Word and Excel files, such as spending, it can't answer.
- **Data goes to Anthropic.** This includes questions, query results and any report text they contain. Claude Opus 5.6 requires Anthropic to keep API data for 30 days, so it isn't available to organizations with zero data retention unless Anthropic authorizes it.
- **Cost is an estimate.** A question using about 40,000 input and 3,000 output tokens costs about $0.22 with Opus or $0.11 with Sonnet. Measure this during testing.

## Sources

- [Supabase: Running AI models](https://supabase.com/docs/guides/functions/ai-models)
- [Supabase: Edge Function limits](https://supabase.com/docs/guides/functions/limits)
- [Supabase: Connecting to Postgres](https://supabase.com/docs/guides/functions/connect-to-postgres)
- [Supabase: Edge Function secrets](https://supabase.com/docs/guides/functions/secrets)
- [Anthropic: Models](https://platform.claude.com/docs/en/models/overview)
- [Anthropic: Get an API key](https://platform.claude.com/docs/en/get-api-key)
- [Anthropic: Data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
