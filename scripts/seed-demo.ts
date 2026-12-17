// Seeds JEVA demo users and reports.
//
//   npm run seed          create demo users (idempotent) and reports if none exist
//   npm run seed -- --reset   delete all reports + files first, then re-seed
//
// Needs in .env.local: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY,
// SUPABASE_SECRET_KEY (server-side only), DEMO_PASSWORD (partner + staff demo
// accounts; public, because the sign-in page's demo buttons use it) and
// ADMIN_PASSWORD (admin demo account; private, so strangers can't create accounts).
// Re-running without --reset only syncs users and passwords: existing reports are kept.
//
// Users are created through the Auth admin API (secret key). Reports are then
// driven through the REAL workflow: each step signs in as the partner or staff
// user and calls the same RPCs the app uses (create_report, save_report_section, submit_report,
// start_review, decide_report, reopen_report), so every report has a genuine
// status history. Finally, timestamps are spread over recent months with the
// secret key so the dashboard's turnaround numbers look realistic.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import ExcelJS from 'exceljs'
import type { Database } from '../src/types/database.ts'

type Status = Database['public']['Enums']['report_status']
type Client = SupabaseClient<Database>

const url = process.env.VITE_SUPABASE_URL
const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const secretKey = process.env.SUPABASE_SECRET_KEY
const demoPassword = process.env.DEMO_PASSWORD
const adminPassword = process.env.ADMIN_PASSWORD

if (!url || !publishableKey || !secretKey || !demoPassword || !adminPassword) {
  console.error('Missing env. Need VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, DEMO_PASSWORD, ADMIN_PASSWORD in .env.local')
  process.exit(1)
}
if (adminPassword === demoPassword) {
  console.error('ADMIN_PASSWORD must differ from DEMO_PASSWORD: the demo password is public.')
  process.exit(1)
}

const passwordFor = (u: { role: string }) => (u.role === 'admin' ? adminPassword! : demoPassword!)

const admin = createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

const ORG = {
  himalaya: '0b5a6d1e-1111-4c2a-9a01-000000000001',
  kaveri: '0b5a6d1e-2222-4c2a-9a01-000000000002',
  lagoClaro: '0b5a6d1e-3333-4c2a-9a01-000000000003',
} as const

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

interface DemoUser {
  key: string
  email: string
  full_name: string
  role: 'partner' | 'staff' | 'admin'
  organization_id: string | null
}

const USERS: DemoUser[] = [
  { key: 'partner', email: 'partner@jeva.demo', full_name: 'Maya Gurung', role: 'partner', organization_id: ORG.himalaya },
  { key: 'partnerKaveri', email: 'partner.kaveri@jeva.demo', full_name: 'Arjun Raman', role: 'partner', organization_id: ORG.kaveri },
  { key: 'partnerLago', email: 'partner.lagoclaro@jeva.demo', full_name: 'Lucía Méndez', role: 'partner', organization_id: ORG.lagoClaro },
  { key: 'staff', email: 'staff@jeva.demo', full_name: 'Dana Whitfield', role: 'staff', organization_id: null },
  { key: 'admin', email: 'admin@jeva.demo', full_name: 'Sam Ortega', role: 'admin', organization_id: null },
]

// Where each report ends up. The path to get there is replayed through the RPCs.
interface DemoReport {
  partner: string
  title: string
  period: string
  target: Status
  comment?: string
  monthsAgo: number // when it was created
  reviewDays?: number // submitted -> decided
}

const REPORTS: DemoReport[] = [
  { partner: 'partner', title: 'Cataract Surgery Outreach — Annual Report', period: 'FY2026', target: 'approved', monthsAgo: 5, reviewDays: 6 },
  { partner: 'partner', title: 'Pediatric Screening Camps', period: '2026 Q2', target: 'approved', monthsAgo: 4, reviewDays: 9 },
  { partner: 'partner', title: 'Mobile Eye Camp — Far West Province', period: '2026 Q3', target: 'changes_requested', monthsAgo: 2, reviewDays: 4,
    comment: 'Please break out the transport costs by camp and add the follow-up visit numbers to the narrative.' },
  { partner: 'partner', title: 'Vision Centre Operations', period: '2026 Q4', target: 'submitting', monthsAgo: 0 },
  { partner: 'partnerKaveri', title: 'Diabetic Retinopathy Screening Program', period: '2026 H1', target: 'approved', monthsAgo: 6, reviewDays: 12 },
  { partner: 'partnerKaveri', title: 'Community Health Worker Training', period: '2026 Q2', target: 'rejected', monthsAgo: 4, reviewDays: 7,
    comment: 'The financial report covers a different grant period than the narrative. Please submit a new report for the correct period.' },
  { partner: 'partnerKaveri', title: 'Low-Cost Spectacles Distribution', period: '2026 Q3', target: 'under_review', monthsAgo: 1 },
  { partner: 'partnerKaveri', title: 'Surgical Training Fellowship', period: '2026 Q4', target: 'submitted', monthsAgo: 0 },
  { partner: 'partnerLago', title: 'Indigenous Communities Eye Health', period: '2026 H1', target: 'approved', monthsAgo: 5, reviewDays: 5 },
  { partner: 'partnerLago', title: 'Glaucoma Follow-up Clinics', period: '2026 Q3', target: 'approved', monthsAgo: 2, reviewDays: 3 },
  { partner: 'partnerLago', title: 'Women & Girls Vision Access', period: '2026 Q3', target: 'under_review', monthsAgo: 1 },
  { partner: 'partnerLago', title: 'Highland Outreach Expansion', period: '2026 Q4', target: 'submitted', monthsAgo: 0 },
  { partner: 'partnerLago', title: 'Optical Workshop Sustainability', period: '2026 Q4', target: 'changes_requested', monthsAgo: 1, reviewDays: 2,
    comment: 'Narrative looks good. Please add the revenue line for spectacle sales to the financials.' },
]

// ---------------------------------------------------------------------------

async function ensureUsers(): Promise<Map<string, string>> {
  const ids = new Map<string, string>()
  const { data: list, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (error) throw error

  for (const u of USERS) {
    const app_metadata = { role: u.role, organization_id: u.organization_id, full_name: u.full_name }
    const existing = list.users.find((x) => x.email === u.email)

    if (existing) {
      const { error: updErr } = await admin.auth.admin.updateUserById(existing.id, { password: passwordFor(u), app_metadata })
      if (updErr) throw updErr
      // keep the profile in sync with app_metadata
      const { error: profErr } = await admin.from('profiles')
        .update({ full_name: u.full_name, role: u.role, organization_id: u.organization_id })
        .eq('id', existing.id)
      if (profErr) throw profErr
      ids.set(u.key, existing.id)
      console.log(`  user exists  ${u.email}`)
    } else {
      const { data, error: createErr } = await admin.auth.admin.createUser({
        email: u.email, password: passwordFor(u), email_confirm: true, app_metadata, user_metadata: { full_name: u.full_name },
      })
      if (createErr || !data.user) throw createErr ?? new Error('createUser returned no user')
      ids.set(u.key, data.user.id)
      console.log(`  user created ${u.email}`)
    }
  }
  return ids
}

const sessions = new Map<string, Client>()
async function as(key: string): Promise<Client> {
  const cached = sessions.get(key)
  if (cached) return cached
  const user = USERS.find((u) => u.key === key)!
  const client = createClient<Database>(url!, publishableKey!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: passwordFor(user) })
  if (error) throw new Error(`sign in as ${user.email}: ${error.message}`)
  sessions.set(key, client)
  return client
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

async function narrativeDocx(r: DemoReport, orgName: string): Promise<Buffer> {
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({ text: r.title, heading: HeadingLevel.HEADING_1 }),
        new Paragraph({ children: [new TextRun({ text: `${orgName} · Reporting period ${r.period}`, italics: true })] }),
        new Paragraph({ text: 'Summary', heading: HeadingLevel.HEADING_2 }),
        new Paragraph('During this period the program continued to expand access to quality eye care in underserved communities. '
          + 'Screening camps were held in partnership with local health posts, and patients needing surgery were referred to the base hospital.'),
        new Paragraph({ text: 'Outcomes', heading: HeadingLevel.HEADING_2 }),
        new Paragraph(`• ${1200 + Math.floor(Math.random() * 3000)} people screened`),
        new Paragraph(`• ${150 + Math.floor(Math.random() * 600)} sight-restoring surgeries`),
        new Paragraph(`• ${300 + Math.floor(Math.random() * 900)} pairs of spectacles dispensed`),
        new Paragraph({ text: 'Challenges and next steps', heading: HeadingLevel.HEADING_2 }),
        new Paragraph('Monsoon road closures delayed two camps; both were rescheduled. Next period we will train two additional '
          + 'community health workers and pilot SMS reminders for follow-up visits.'),
        new Paragraph({ children: [new TextRun({ text: 'Demo document generated for JEVA. Figures are illustrative.', size: 16, color: '888888' })] }),
      ],
    }],
  })
  return Packer.toBuffer(doc)
}

async function financialXlsx(r: DemoReport, orgName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Budget vs Actual')
  ws.columns = [
    { header: 'Line item', key: 'item', width: 32 },
    { header: 'Budget (USD)', key: 'budget', width: 16 },
    { header: 'Actual (USD)', key: 'actual', width: 16 },
    { header: 'Variance (USD)', key: 'variance', width: 16 },
  ]
  const lines = ['Surgical supplies', 'Screening camps', 'Staff & training', 'Transport', 'Spectacles', 'Administration']
  lines.forEach((item, i) => {
    const budget = 4000 + Math.round(Math.random() * 16000)
    const actual = Math.round(budget * (0.85 + Math.random() * 0.25))
    const row = i + 2
    ws.addRow({ item, budget, actual, variance: { formula: `C${row}-B${row}` } })
  })
  const total = lines.length + 2
  ws.addRow({ item: 'Total', budget: { formula: `SUM(B2:B${total - 1})` }, actual: { formula: `SUM(C2:C${total - 1})` }, variance: { formula: `C${total}-B${total}` } })
  ws.getRow(1).font = { bold: true }
  ws.getRow(total).font = { bold: true }
  ;['B', 'C', 'D'].forEach((c) => (ws.getColumn(c).numFmt = '#,##0'))
  ws.insertRow(1, [`${orgName} — ${r.title} (${r.period})`])
  ws.getRow(1).font = { bold: true, size: 13 }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

async function uploadDocs(partner: Client, r: DemoReport, reportId: string, orgId: string, orgName: string, uploaderId: string) {
  const files = [
    { kind: 'narrative' as const, name: `${slug(r.title)}-narrative.docx`, mime: DOCX_MIME, body: await narrativeDocx(r, orgName) },
    { kind: 'financial' as const, name: `${slug(r.title)}-financials.xlsx`, mime: XLSX_MIME, body: await financialXlsx(r, orgName) },
  ]
  for (const f of files) {
    const path = `${orgId}/${reportId}/${f.kind}/${f.name}`
    const up = await partner.storage.from('report-files').upload(path, f.body, { contentType: f.mime, upsert: false })
    if (up.error) throw new Error(`upload ${path}: ${up.error.message}`)
    must(await partner.from('report_documents').insert({
      report_id: reportId, kind: f.kind, storage_path: path, file_name: f.name, mime_type: f.mime,
      size_bytes: f.body.byteLength, uploaded_by: uploaderId,
    }), `record ${f.name}`)
  }
}

// The text partners type in the form. Figures are illustrative.
function sectionText(r: DemoReport, orgName: string) {
  return {
    summary: `${r.title} continued through ${r.period}, led by ${orgName} with local health posts.\n\n`
      + 'Screening camps ran in communities with no eye-care service of their own, and patients who needed surgery were referred to the base hospital.',
    results: 'Teams screened people at every planned site, dispensed spectacles on the day where possible, and followed up with surgical patients by phone.\n\n'
      + 'The attached narrative and financial report give the full figures by site.',
    next_steps: 'We will train two more community health workers and pilot SMS reminders for follow-up visits.\n\n'
      + 'Two camps delayed by road closures are already rescheduled.',
  }
}

async function writeSections(partner: Client, r: DemoReport, reportId: string, orgName: string) {
  const text = sectionText(r, orgName)
  for (const section of ['summary', 'results', 'next_steps'] as const) {
    // The draft is left part-finished, so the demo shows what a partner still has to do.
    if (r.target === 'submitting' && section === 'next_steps') continue
    must(await partner.rpc('save_report_section', {
      p_report_id: reportId, p_section: section, p_body: text[section], p_base_version: 0,
    }), `save ${section}`)
  }
}

async function seedReport(r: DemoReport, ids: Map<string, string>, orgNames: Map<string, string>) {
  const partnerUser = USERS.find((u) => u.key === r.partner)!
  const partner = await as(r.partner)
  const staff = await as('staff')
  const orgId = partnerUser.organization_id!
  const orgName = orgNames.get(orgId)!

  const reportId = must(await partner.rpc('create_report', { p_title: r.title, p_reporting_period: r.period }), 'create_report')
  await writeSections(partner, r, reportId, orgName)
  await uploadDocs(partner, r, reportId, orgId, orgName, ids.get(r.partner)!)
  if (r.target === 'submitting') return reportId

  must(await partner.rpc('submit_report', { p_report_id: reportId }), 'submit_report')
  if (r.target === 'submitted') return reportId

  must(await staff.rpc('start_review', { p_report_id: reportId }), 'start_review')
  if (r.target === 'under_review') return reportId

  must(await staff.rpc('decide_report', { p_report_id: reportId, p_decision: r.target, p_comment: r.comment }), 'decide_report')
  return reportId
}

// Spread timestamps over the past months (secret key; clients can't do this).
async function backdate(reportId: string, r: DemoReport) {
  const DAY = 86_400_000
  const created = new Date(Date.now() - r.monthsAgo * 30 * DAY - Math.random() * 10 * DAY)
  const submitted = new Date(created.getTime() + (1 + Math.random() * 4) * DAY)
  const reviewStart = new Date(submitted.getTime() + (0.5 + Math.random()) * DAY)
  const decided = new Date(submitted.getTime() + (r.reviewDays ?? 3) * DAY)
  const now = Date.now()
  const clamp = (d: Date) => new Date(Math.min(d.getTime(), now - 60_000)).toISOString()

  const update: Database['public']['Tables']['reports']['Update'] = { created_at: clamp(created) }
  if (r.target !== 'submitting') update.submitted_at = clamp(submitted)
  if (['approved', 'rejected', 'changes_requested'].includes(r.target)) update.decided_at = clamp(decided)
  must(await admin.from('reports').update(update).eq('id', reportId), 'backdate report')

  const { data: events } = await admin.from('report_status_events').select('id, to_status').eq('report_id', reportId).order('id')
  const when: Record<string, string> = {
    submitting: clamp(created), submitted: clamp(submitted), under_review: clamp(reviewStart),
    approved: clamp(decided), rejected: clamp(decided), changes_requested: clamp(decided),
  }
  let last = clamp(created)
  for (const e of events ?? []) {
    must(await admin.from('report_status_events').update({ created_at: when[e.to_status] }).eq('id', e.id), 'backdate event')
    if (when[e.to_status]! > last) last = when[e.to_status]!
  }
  // Files arrive the day after the report is started; updated_at follows the latest status change.
  const filesAt = clamp(new Date(created.getTime() + 0.8 * DAY))
  must(await admin.from('report_documents').update({ created_at: filesAt }).eq('report_id', reportId), 'backdate documents')
  must(await admin.from('reports').update({ updated_at: last }).eq('id', reportId), 'backdate updated_at')
}

async function reset() {
  console.log('Resetting reports and files…')
  const { data: objects } = await admin.from('report_documents').select('storage_path')
  const paths = (objects ?? []).map((o) => o.storage_path)
  for (let i = 0; i < paths.length; i += 100) {
    await admin.storage.from('report-files').remove(paths.slice(i, i + 100))
  }
  must(await admin.from('reports').delete().neq('id', '00000000-0000-0000-0000-000000000000'), 'delete reports')
}

async function main() {
  if (process.argv.includes('--reset')) await reset()

  console.log('Users:')
  const ids = await ensureUsers()

  const { count } = await admin.from('reports').select('id', { count: 'exact', head: true })
  if ((count ?? 0) > 0) {
    console.log(`\n${count} reports already exist; skipping report seed (use --reset to start over).`)
    return
  }

  const { data: orgs } = await admin.from('organizations').select('id, name')
  const orgNames = new Map((orgs ?? []).map((o) => [o.id, o.name]))

  console.log('\nReports:')
  for (const r of REPORTS) {
    const id = await seedReport(r, ids, orgNames)
    await backdate(id, r)
    console.log(`  ${r.target.padEnd(18)} ${r.title}`)
  }
  console.log('\nDone.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
