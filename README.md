# JEVA

Jake's Seva: a partner-reporting workflow app built as a demo for a role at SEVA Foundation. JEVA is an independent project. It is not an official SEVA tool, and the partner organizations and reports in it are fictional.

Partner eye-care programs fill in a short report form each period, and attach a **narrative** (Word) and a **financial report** (Excel). Program staff review each report and approve it, reject it or ask for changes. Staff and admins get a dashboard on who hasn't submitted, how quick reviews are and which submissions need a follow-up.

**Stack:** React 19 + Vite + TypeScript, Tailwind v4 + shadcn/ui, [Supabase UI Library](https://supabase.com/ui) blocks, and Supabase (Auth, Postgres + RLS, Storage, Realtime, Edge Functions). Hosted on Vercel.

## Roles and workflow

| Role | Can |
|---|---|
| **Partner** | Create reports for their own organization, write the report and attach files while it is a draft, send it for review, and reopen it when changes are requested |
| **Staff** | See every partner's reports, start reviews, decide (a comment is required to reject or request changes), and see the dashboard |
| **Admin** | Everything staff can do, plus create accounts and ask the Agent about the data. There is no public sign-up |

```
submitting ──submit──▶ submitted ──start review──▶ under review ──decide──▶ approved
     ▲                                                              ├──────▶ rejected
     └───────────────reopen──────── changes requested ◀─────────────┘
```

Every transition writes a row to `report_status_events`. The report page shows that history as a timeline, with how long the report sat in each status.

## How Supabase is used

| Feature | Where |
|---|---|
| **Auth** | Email and password sign-in using the UI Library `password-based-auth` block. Sign-up is disabled. Role and organization live in `app_metadata`, which users cannot edit, and a trigger syncs them into `profiles` |
| **Postgres + RLS** | Reads are scoped by RLS: partners see only their organization, and staff see everything. Security-definer helpers live in a `private` schema |
| **Workflow as RPCs** | `create_report`, `save_report_section`, `submit_report`, `reopen_report`, `start_review` and `decide_report` are Postgres functions. Clients have **no** INSERT or UPDATE grant on `reports` or `report_sections`, so every status change goes through a function that checks the role, organization and current status in one place |
| **Storage** | A private `report-files` bucket with paths `{org}/{report}/{kind}/{file}`. Storage policies reuse the same org check. Uploads go through the UI Library `dropzone` block, and downloads use 60-second signed URLs |
| **Realtime** | `postgres_changes` on `reports` and `report_status_events` keeps lists and report pages current without a refresh. The dashboard is deliberately not live: it loads once when opened. RLS applies, so partners only receive their own organization's rows. The `realtime-avatar-stack` block shows which staff are viewing a report |
| **Edge Function** | `admin-create-user` checks that the caller is an admin, then creates the user with the secret key. That key never reaches the browser |
| **Edge Function `agent`** | Answers an admin's questions with read-only SQL written by Claude. See [Agent](#agent) |
| **Views** | `report_status_counts` and `report_turnaround` are `security_invoker` views, so RLS still applies to them |

### The security model in one paragraph

RLS decides what each user can *read*. A few explicit Postgres functions decide what each user can *do*: they are the only way to change a report's status, and direct writes are revoked. The one action that needs elevated privileges, creating a user, runs server-side in an Edge Function. Business rules therefore live in six small functions that are easy to read, and a client cannot get around them, whether it is the React app, curl or the browser console. `supabase/tests/workflow_security.sql` checks this with assertions covering cross-organization access, forbidden transitions, outdated saves, missing comments and anonymous access, then rolls everything back.

## Finding a report

The reports table shows 15 at a time. Staff can sort by partner, country, quarter, status and last update, filter by status, partner, country, quarter and last update, or search by title, partner, country, quarter or code. The partner, country and quarter filters each take several values. Partners get the same, minus partner and country. "Quarter" is what the table calls `reporting_period`. The view is kept in the browser's history rather than the address, so the URL stays `/reports`; it survives a reload and coming back from a report, but can't be shared as a link. The browser holds the whole list and does this work itself; the rules are in `src/lib/report-list.ts`.

## Writing a report on a poor connection

A report has three sections (Summary, Results, Next steps), and the form saves by itself:

1. **On the device first.** Text goes to `localStorage` within half a second of typing, so a dropped connection, refresh or crash loses almost nothing. It is removed as soon as the server has it.
2. **Then to Supabase**, every few seconds, when a field loses focus, and when the connection returns. Failed saves are retried, less often each time.
3. **Versions prevent overwriting.** Each save names the version it was based on. If another computer saved newer text, the partner sees both and chooses. A save whose reply was lost is repeated exactly, which the database accepts, so it never looks like a conflict.
4. **One tab edits at a time**, using Web Locks. Other tabs mirror the text and offer "Edit here".
5. **Sending waits for the sync**, so reviewers always get the text that was on screen.

Limits: opening or reloading JEVA still needs internet, and text waiting on a device syncs when that report is next opened there. Unsent text is readable by anyone with access to that browser profile, so signing out warns about it.

The rules live in `src/lib/report-draft.ts`, which has no React or Supabase in it. `npm test` runs its tests.

## Agent

Admins have an **Agent** tab. They ask a question in plain language, Claude writes and runs SQL, and the answer shows its evidence: every query, what it returned, and buttons to copy the SQL or run it again.

- **Read-only by login.** The SQL runs as `ai_reader`, a Postgres login that can only SELECT, and only the columns granted in its migration. It can't read emails, storage paths, `auth` or the chat itself. Every query runs in a read-only transaction that is rolled back.
- **Evidence is recorded by the server.** Each fact must name a query that really ran for that question. If it doesn't, Claude gets one chance to fix it, and after that no answer is shown. This proves where a figure came from, not that the query was the right one to ask, so the purpose and SQL are there to check.
- **No attached files.** The Agent sees file names and sizes, not contents.
- **Data goes to Anthropic:** questions, query results and any report text in them.

The code is in `supabase/functions/agent/`. Models are in `models.ts` and the per-question caps in `limits.ts`. Conversations are in `ai_conversations`, `ai_turns` and `ai_queries`, and each admin sees only their own.

To set it up, add two Edge Function secrets, `ANTHROPIC_API_KEY` and `AI_READER_PASSWORD`, and give the login the same password in the SQL editor: `alter role ai_reader with password '...';`. Locally the secrets go in `supabase/functions/.env`, which is not committed.

| Check | Covers |
|---|---|
| `npm test` | The evidence rule, the caps and each way a question can fail |
| `supabase/tests/ai_reader_security.sql` | What the login can't do, and who can read conversations |
| `npm run agent:check` | 16 questions with known answers, on both models. Local database only. Uses the real Claude API, so it costs money |

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the values (see below)
npm run dev
```

`.env.local`:

| Variable | Notes |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | From the Supabase dashboard (Project Settings → API) |
| `DEMO_PASSWORD`, `VITE_DEMO_PASSWORD` | Password for the partner and staff demo accounts. It is **public**: the `VITE_` copy is built into the app for the one-click demo buttons |
| `ADMIN_PASSWORD` | Password for `admin@jeva.demo` only. It is **private** and never `VITE_`-prefixed, because admins can create accounts |
| `SUPABASE_SECRET_KEY` | **Server-side only.** Used by the seed script. Never give it a `VITE_` prefix |

### Database

The migrations are in `supabase/migrations/`. Apply them with the Supabase CLI (`npx supabase db push`) or the Supabase MCP server. Then seed the demo:

```bash
npm run seed            # 150 partners in 20 countries, about 500 reports with real .docx/.xlsx files
npm run seed -- --reset # wipe reports and files, then seed again
```

For 14 partners, the seed signs in as each demo user and creates the reports through the same RPCs the app uses. The other 136 (`scripts/demo-partners.ts`) are inserted directly with the secret key, because Supabase limits how fast accounts can sign in; their passwords are random, so nobody can sign in as them. It then backdates timestamps and records follow-up reasons, so the dashboard has a believable history: the Excel file is what most often holds partners up, and the Word narrative is what most often needs a follow-up. Reviewers can't record follow-up reasons in the app yet, so only seeded reports have them.

Demo accounts:

| Email | Role | Organization | Password |
|---|---|---|---|
| `partner@jeva.demo` | Partner | Himalaya Sight Collective, Nepal | `DEMO_PASSWORD` (one-click on sign-in) |
| `partner.kaveri@jeva.demo` | Partner | Kaveri Vision Trust, India | `DEMO_PASSWORD` |
| `partner.lagoclaro@jeva.demo` | Partner | Lago Claro Eye Clinic, Guatemala | `DEMO_PASSWORD` |
| 11 more partners, listed in `scripts/seed-demo.ts` | Partner | | `DEMO_PASSWORD` |
| `staff@jeva.demo` | Staff | | `DEMO_PASSWORD` (one-click on sign-in) |
| `admin@jeva.demo` | Admin | | `ADMIN_PASSWORD`, private and shared on request |

Partner and staff are open to anyone on purpose: visitors can create reports and move them through review, and `npm run seed -- --reset` restores the sample data. Admin is not one-click, because it can create accounts.

## Languages

The interface is available in English, Spanish, Nepali and Khmer, using [react-i18next](https://react.i18next.com). The switcher is at the top of the sign-in screens and in the sidebar (the header on phones). The choice is remembered per browser; the first visit follows the browser's language.

- Strings live in `src/i18n/locales/{en,es,ne,km}.json`. English is the source: `t()` keys are typed from it, and `npm run build` fails if another catalog is missing a key.
- To add a language, add its catalog and list it in `src/i18n/index.ts`. If Geist lacks its script, add a font in `src/index.css`; if Chromium lacks its date data, add it to `MANUAL_DATES` in `src/lib/format.ts`.
- Errors from Postgres, the Edge Function and Supabase Auth arrive in English. `src/lib/server-errors.ts` maps the known ones to translated messages, so update it when you change an error's wording.
- What people type (report titles, comments, organization names) is shown as written. Password-reset emails use the Supabase email template.

## Deploy (Vercel)

1. Import the repository in Vercel. The framework preset is Vite, and `vercel.json` already has the SPA rewrite.
2. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_DEMO_PASSWORD` as environment variables. Do **not** add `SUPABASE_SECRET_KEY` or `ADMIN_PASSWORD`: neither is needed by the app.
3. In Supabase → Authentication → URL Configuration, set the Site URL to the Vercel domain and add `https://<domain>/update-password` to the Redirect URLs, so that password-reset links work.

## Project layout

```
src/
  routes/          login, reports, report-new, report-detail, dashboard, accounts
  components/      app shell, status badge, document uploader, Supabase UI blocks, shadcn/ui
  i18n/            language setup and the en/es/ne/km catalogs
  lib/             supabase client, auth context, queries + realtime, report auto-save, reports table rules, dashboard numbers, status keys, formatting
  types/database.ts  generated from the schema
supabase/
  migrations/      schema, RLS, workflow RPCs, storage, realtime + dashboard views
  functions/admin-create-user/
  functions/agent/     the Agent: Claude, read-only SQL and the evidence check
  tests/               security checks: workflow_security.sql, ai_reader_security.sql
scripts/               seed-demo.ts, demo-partners.ts, agent-questions.ts
tests/                 auto-save, reports table, dashboard and Agent tests (npm test, needs Node 24.5+)
```
