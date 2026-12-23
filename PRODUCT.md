# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Partners**: staff at partner eye-care organizations (hospitals, outreach programs, community clinics) in places like Nepal, India and Guatemala. They are often small teams, sometimes on slow or unreliable connections, and reporting is one job among many. Their job: get the period's narrative (Word) and financial report (spreadsheet) to the funder, find out quickly whether anything more is needed, and fix it without back-and-forth email.
- **Staff**: program staff at the funding foundation. Their job: work through a queue of incoming partner reports, open the documents, and approve, reject or request changes with a clear comment. They also need to see at a glance where every report stands.
- **Admins**: staff with one extra duty, creating accounts for partners and colleagues. There is no public sign-up.

Design for these people doing real work. JEVA is treated as the real product, not a demo with an explainer layer. The login screen's one-click role buttons are the only demo affordance.

## Product Purpose

JEVA replaces emailed attachments and spreadsheets-of-spreadsheets for partner grant reporting. A partner creates a report for a period, fills in the report form, attaches the narrative and financials, and submits it. Staff move it through `submitted → under review → approved | rejected | changes requested`. If changes are requested, the partner reopens the report, updates it and resubmits. Everyone sees the current status and the full history.

Success means partners submit with no help, staff never have to ask "did you send it?", and anyone can tell in seconds how many reports are waiting, stuck or done.

## Positioning

JEVA is built for the relationship between a funder and its field partners in eye care. It is not a generic form builder or document inbox. The workflow rules (who can move a report to which status, and when files can still change) are enforced in the database itself, so the status a partner sees is always the truth.

The name is a play on SEVA Foundation's. The project was built by Jake Morales as a working demonstration for a role at SEVA. It is an independent project, not an official SEVA tool.

## Operating Context

- Partners work from office desktops or laptops, sometimes on shared machines and slow connections. Files come from Word and Excel (.docx, .xlsx, also .csv, .xls, .doc and .pdf), up to 10 MB each.
- Staff work through a review queue on a laptop, alongside the documents themselves. Report lists update in real time as partners submit and colleagues decide. The dashboard is a snapshot from when it was opened, for three questions: who hasn't submitted and why, whether reviews are quick, and whether submissions are good or need a follow-up.
- Reports are identified by a title and a reporting period (for example "2026 Q3" or "FY2026") and belong to a partner organization.

## Capabilities and Constraints

- Roles: partner (scoped to their organization), staff (all organizations), admin (staff plus account creation).
- Status vocabulary, used exactly: Submitting (draft), Submitted, Under review, Approved, Rejected, Changes requested.
- A report has three written sections (Summary, Results, Next steps; plain text). All three, plus at least one narrative and one financial document, are needed before it can be submitted. Text and files can only change while the report is Submitting.
- The form saves on the partner's device first, then online, so a dropped connection doesn't lose work. One tab edits a report at a time.
- A comment is required to reject or request changes, and it is shown to the partner.
- Every status change is recorded in the history (who, when, comment).
- Stack: Vite + React + TypeScript, Tailwind v4, shadcn/ui and Supabase UI Library blocks, with Supabase for Auth, Postgres (RLS plus workflow RPCs), Storage, Realtime and Edge Functions. Deployed on Vercel.

## Brand Commitments

- The name is **JEVA**.
- Echo the general feel of SEVA Foundation's public presence: a humanitarian, eye-care mission that is warm, human and hopeful rather than corporate SaaS. Never use SEVA's logo, marks, official copy, or anything that would make JEVA read as an official SEVA product.
- **Palette (pinned by Jake):** SEVA Foundation website colours: plum `#801a50` (with `#82024d` / `#770048`), sunrise orange `#f05422` / `#e8451a`, magenta `#cc1a75`, amber `#fd800d`, gold `#ffe055`, on white with neutral greys. The SEVA site's typeface (Gotham) and logo are not used.
- **Layout (chosen over three rounds of directions):** the category standard, an admin tool done at full craft. The quality bar is **Stripe Dashboard**: calm, data-heavy, clear tables, filters and detail pages. Conventions are embraced, with no quirky metaphors.
- Voice: plain, respectful and specific. Partners are colleagues, not "users". Prefer "Send for review" clarity over jargon.

## Evidence on Hand

- Seeded demo data (`scripts/seed-demo.ts`): 150 fictional partner organizations in 20 countries (such as Himalaya Sight Collective in Nepal, Kaveri Vision Trust in India and Lago Claro Eye Clinic in Guatemala), an account for each, plus one staff and one admin, and about 500 reports across every status, with generated .docx and .xlsx files.
- All figures in the demo documents are illustrative. Do not present them as real outcomes. There are no real testimonials, metrics or partner names.

## Product Principles

1. **The partner's time is the scarcest resource.** Every step of submitting should be obvious, forgiving and fast on a slow connection.
2. **Status is the truth.** Show where every report stands, who acted last, and what happens next, in the same words everywhere.
3. **Say what's needed, not just what's wrong.** Requests for changes and errors tell the partner exactly what to do next.
4. **Staff should see the whole field at a glance**, then go straight to the one report that needs them.

## Accessibility & Inclusion

No formal standard has been set. Partners may be non-native English speakers on older hardware and slow networks, so favor plain language, legible type and light pages.
