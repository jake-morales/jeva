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
// status history. Finally, the secret key spreads timestamps over recent months and records
// why reports were sent back, which the app has no form for yet.
//
// That covers the 14 partners written out below. Another 136 come from demo-partners.ts and are
// inserted directly with the secret key, because Supabase limits how fast accounts can sign in.
// Nobody needs to sign in as those, so their passwords are random.
//
// The data is shaped to tell a story on the dashboard: the Excel financial report is what
// most often stops partners from submitting, and the Word narrative is what most often
// needs a follow-up.

import { randomBytes, randomUUID } from 'node:crypto'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import ExcelJS from 'exceljs'
import type { Database } from '../src/types/database.ts'
import { bulkPartners, type BulkPartner, type BulkReport } from './demo-partners.ts'

type Status = Database['public']['Enums']['report_status']
type Section = Database['public']['Enums']['report_section']
type Kind = Database['public']['Enums']['document_kind']
type Reason = Database['public']['Enums']['follow_up_reason']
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

// All fictional. The first three are also in supabase/seed.sql. demo-partners.ts has the rest.
const ORG = {
  himalaya: { id: '0b5a6d1e-1111-4c2a-9a01-000000000001', name: 'Himalaya Sight Collective', country: 'Nepal' },
  kaveri: { id: '0b5a6d1e-2222-4c2a-9a01-000000000002', name: 'Kaveri Vision Trust', country: 'India' },
  lagoClaro: { id: '0b5a6d1e-3333-4c2a-9a01-000000000003', name: 'Lago Claro Eye Clinic', country: 'Guatemala' },
  tonleSap: { id: '0b5a6d1e-4444-4c2a-9a01-000000000004', name: 'Tonle Sap Eye Care', country: 'Cambodia' },
  rapti: { id: '0b5a6d1e-5555-4c2a-9a01-000000000005', name: 'Rapti Valley Eye Centre', country: 'Nepal' },
  sundarban: { id: '0b5a6d1e-6666-4c2a-9a01-000000000006', name: 'Sundarban Sight Mission', country: 'Bangladesh' },
  altiplano: { id: '0b5a6d1e-7777-4c2a-9a01-000000000007', name: 'Altiplano Vision Project', country: 'Peru' },
  rukwa: { id: '0b5a6d1e-8888-4c2a-9a01-000000000008', name: 'Rukwa Community Eye Program', country: 'Tanzania' },
  mekong: { id: '0b5a6d1e-9999-4c2a-9a01-000000000009', name: 'Mekong Lens Initiative', country: 'Cambodia' },
  deccan: { id: '0b5a6d1e-1010-4c2a-9a01-000000000010', name: 'Deccan Rural Eye Network', country: 'India' },
  karnali: { id: '0b5a6d1e-1111-4c2a-9a01-000000000011', name: 'Karnali Outreach Eye Unit', country: 'Nepal' },
  sierraNorte: { id: '0b5a6d1e-1212-4c2a-9a01-000000000012', name: 'Sierra Norte Eye Brigade', country: 'Mexico' },
  zambezi: { id: '0b5a6d1e-1313-4c2a-9a01-000000000013', name: 'Zambezi Sight Partners', country: 'Zambia' },
  coralCoast: { id: '0b5a6d1e-1414-4c2a-9a01-000000000014', name: 'Coral Coast Eye Clinic', country: 'Fiji' },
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
  { key: 'partner', email: 'partner@jeva.demo', full_name: 'Maya Gurung', role: 'partner', organization_id: ORG.himalaya.id },
  { key: 'partnerKaveri', email: 'partner.kaveri@jeva.demo', full_name: 'Arjun Raman', role: 'partner', organization_id: ORG.kaveri.id },
  { key: 'partnerLago', email: 'partner.lagoclaro@jeva.demo', full_name: 'Lucía Méndez', role: 'partner', organization_id: ORG.lagoClaro.id },
  { key: 'partnerTonleSap', email: 'partner.tonlesap@jeva.demo', full_name: 'Sokha Chann', role: 'partner', organization_id: ORG.tonleSap.id },
  { key: 'partnerRapti', email: 'partner.rapti@jeva.demo', full_name: 'Bikash Tharu', role: 'partner', organization_id: ORG.rapti.id },
  { key: 'partnerSundarban', email: 'partner.sundarban@jeva.demo', full_name: 'Nusrat Karim', role: 'partner', organization_id: ORG.sundarban.id },
  { key: 'partnerAltiplano', email: 'partner.altiplano@jeva.demo', full_name: 'Diego Quispe', role: 'partner', organization_id: ORG.altiplano.id },
  { key: 'partnerRukwa', email: 'partner.rukwa@jeva.demo', full_name: 'Neema Mollel', role: 'partner', organization_id: ORG.rukwa.id },
  { key: 'partnerMekong', email: 'partner.mekong@jeva.demo', full_name: 'Dara Pich', role: 'partner', organization_id: ORG.mekong.id },
  { key: 'partnerDeccan', email: 'partner.deccan@jeva.demo', full_name: 'Kavya Reddy', role: 'partner', organization_id: ORG.deccan.id },
  { key: 'partnerKarnali', email: 'partner.karnali@jeva.demo', full_name: 'Sunita Rokaya', role: 'partner', organization_id: ORG.karnali.id },
  { key: 'partnerSierraNorte', email: 'partner.sierranorte@jeva.demo', full_name: 'Tomás Aquino', role: 'partner', organization_id: ORG.sierraNorte.id },
  { key: 'partnerZambezi', email: 'partner.zambezi@jeva.demo', full_name: 'Mutale Banda', role: 'partner', organization_id: ORG.zambezi.id },
  { key: 'partnerCoralCoast', email: 'partner.coralcoast@jeva.demo', full_name: 'Litia Vakacegu', role: 'partner', organization_id: ORG.coralCoast.id },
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
  daysAgo: number // when it was created
  missing?: (Section | Kind)[] // for drafts: what the partner hasn't added yet
  waitDays?: number // submitted -> under review
  reviewDays?: number // under review -> decided
  /** Sent back for changes first. An approved report with this was fixed, resent and then approved. */
  followUp?: { reasons: Reason[]; comment: string }
}

type ReportName = Pick<DemoReport, 'title' | 'period'>

const REPORTS: DemoReport[] = [
  // Not submitted: eight partners, seven of them without the Excel file.
  { partner: 'partner', title: 'Vision Centre Operations', period: '2026 Q4', target: 'submitting', daysAgo: 6, missing: ['financial', 'next_steps'] },
  { partner: 'partnerRapti', title: 'School Eye Health Program', period: '2026 Q4', target: 'submitting', daysAgo: 9, missing: ['financial'] },
  { partner: 'partnerSundarban', title: 'River Boat Eye Clinics', period: '2026 Q4', target: 'submitting', daysAgo: 12, missing: ['financial', 'narrative'] },
  { partner: 'partnerRukwa', title: 'Trachoma Prevention', period: '2026 Q4', target: 'submitting', daysAgo: 8, missing: ['financial', 'narrative', 'next_steps'] },
  { partner: 'partnerMekong', title: 'Provincial Refraction Services', period: '2026 Q4', target: 'submitting', daysAgo: 14, missing: ['financial'] },
  { partner: 'partnerKarnali', title: 'Mountain District Surgical Camps', period: '2026 Q4', target: 'submitting', daysAgo: 4, missing: ['financial', 'narrative', 'results', 'next_steps'] },
  { partner: 'partnerSierraNorte', title: 'Village Vision Volunteers', period: '2026 Q4', target: 'submitting', daysAgo: 5, missing: ['financial', 'summary', 'results'] },
  { partner: 'partnerZambezi', title: 'District Hospital Eye Units', period: '2026 Q4', target: 'submitting', daysAgo: 11, missing: ['narrative'] },

  // Waiting on staff.
  { partner: 'partnerKaveri', title: 'Surgical Training Fellowship', period: '2026 Q4', target: 'submitted', daysAgo: 4 },
  { partner: 'partnerLago', title: 'Highland Outreach Expansion', period: '2026 Q4', target: 'submitted', daysAgo: 5 },
  { partner: 'partnerCoralCoast', title: 'Outer Islands Eye Visits', period: '2026 Q4', target: 'submitted', daysAgo: 3 },
  { partner: 'partnerKaveri', title: 'Low-Cost Spectacles Distribution', period: '2026 Q3', target: 'under_review', daysAgo: 12, waitDays: 4 },
  { partner: 'partnerLago', title: 'Women & Girls Vision Access', period: '2026 Q3', target: 'under_review', daysAgo: 10, waitDays: 3 },

  // Sent back for changes: ten, seven of them for a thin Word narrative.
  { partner: 'partner', title: 'Mobile Eye Camp — Far West Province', period: '2026 Q3', target: 'changes_requested', daysAgo: 60, waitDays: 3, reviewDays: 4.5,
    followUp: { reasons: ['narrative_detail', 'financial_totals'], comment: 'Please break out the transport costs by camp and add the follow-up visit numbers to the narrative.' } },
  { partner: 'partnerLago', title: 'Optical Workshop Sustainability', period: '2026 Q3', target: 'changes_requested', daysAgo: 30, waitDays: 2.5, reviewDays: 2.5,
    followUp: { reasons: ['financial_totals'], comment: 'Narrative looks good. Please add the revenue line for spectacle sales to the financials, so the totals match.' } },
  { partner: 'partnerDeccan', title: 'Tele-ophthalmology Pilot', period: '2026 Q3', target: 'changes_requested', daysAgo: 35, waitDays: 3.2, reviewDays: 5.5,
    followUp: { reasons: ['narrative_detail'], comment: 'The narrative is one page. Please describe how the pilot sites were chosen and what patients experienced.' } },
  { partner: 'partnerTonleSap', title: 'Floating Village Screening', period: '2026 Q2', target: 'approved', daysAgo: 150, waitDays: 4.1, reviewDays: 4.2,
    followUp: { reasons: ['narrative_detail', 'results_numbers'], comment: 'Please say more about the villages visited, and add the number of people screened in each.' } },
  { partner: 'partnerRapti', title: 'Primary Eye Care Training', period: '2026 Q2', target: 'approved', daysAgo: 140, waitDays: 2.8, reviewDays: 3.4,
    followUp: { reasons: ['narrative_detail'], comment: 'Please add detail on who was trained and how they are using it.' } },
  { partner: 'partnerSundarban', title: 'Cyclone Season Recovery Clinics', period: '2026 Q2', target: 'approved', daysAgo: 130, waitDays: 5.5, reviewDays: 6.5,
    followUp: { reasons: ['narrative_detail', 'wrong_period'], comment: 'The narrative describes last year’s season. Please update it, with more on what changed this year.' } },
  { partner: 'partnerRukwa', title: 'Community Case Finding', period: '2026 Q2', target: 'approved', daysAgo: 125, waitDays: 3.1, reviewDays: 7.5,
    followUp: { reasons: ['financial_totals', 'wrong_period'], comment: 'The spreadsheet covers January to March and its totals don’t match the budget. Please attach April to June.' } },
  { partner: 'partnerMekong', title: 'Optical Shop Network', period: '2026 Q2', target: 'approved', daysAgo: 120, waitDays: 2.2, reviewDays: 5.2,
    followUp: { reasons: ['narrative_detail', 'results_numbers', 'next_steps_unclear'], comment: 'Please expand the narrative, add sales figures to the results, and say what you plan for the two shops that closed.' } },
  { partner: 'partnerZambezi', title: 'Cataract Referral Pathway', period: '2026 Q3', target: 'changes_requested', daysAgo: 45, waitDays: 6.2, reviewDays: 9,
    followUp: { reasons: ['narrative_detail'], comment: 'Please explain in the narrative why fewer patients reached surgery than were referred.' } },
  { partner: 'partnerAltiplano', title: 'High-Altitude Eye Camps', period: '2026 Q2', target: 'approved', daysAgo: 115, waitDays: 3.6, reviewDays: 2.4,
    followUp: { reasons: ['financial_totals', 'results_numbers'], comment: 'The actuals column doesn’t add up to the total, and the results are missing surgery numbers.' } },

  // Decided without a follow-up.
  { partner: 'partner', title: 'Cataract Surgery Outreach — Annual Report', period: 'FY2026', target: 'approved', daysAgo: 155, waitDays: 2.4, reviewDays: 3.6 },
  { partner: 'partner', title: 'Pediatric Screening Camps', period: '2026 Q2', target: 'approved', daysAgo: 122, waitDays: 3.4, reviewDays: 5.6 },
  { partner: 'partnerKaveri', title: 'Diabetic Retinopathy Screening Program', period: '2026 H1', target: 'approved', daysAgo: 182, waitDays: 7, reviewDays: 13 },
  { partner: 'partnerKaveri', title: 'Community Health Worker Training', period: '2026 Q2', target: 'rejected', daysAgo: 124, waitDays: 2.1, reviewDays: 4.8,
    comment: 'The financial report covers a different grant period than the narrative. Please submit a new report for the correct period.' },
  { partner: 'partnerLago', title: 'Indigenous Communities Eye Health', period: '2026 H1', target: 'approved', daysAgo: 152, waitDays: 1.5, reviewDays: 3.3 },
  { partner: 'partnerLago', title: 'Glaucoma Follow-up Clinics', period: '2026 Q3', target: 'approved', daysAgo: 62, waitDays: 1.2, reviewDays: 1.8 },
  { partner: 'partnerTonleSap', title: 'Hospital Eye Unit Support', period: '2026 Q3', target: 'approved', daysAgo: 50, waitDays: 2.6, reviewDays: 2.7 },
  { partner: 'partnerAltiplano', title: 'Quechua-Language Eye Education', period: '2026 Q3', target: 'approved', daysAgo: 48, waitDays: 3.9, reviewDays: 3.1 },
  { partner: 'partnerDeccan', title: 'Factory Worker Vision Screening', period: '2026 Q2', target: 'approved', daysAgo: 118, waitDays: 4.4, reviewDays: 6.2 },
  { partner: 'partnerKarnali', title: 'Post-Surgery Home Visits', period: '2026 Q3', target: 'approved', daysAgo: 55, waitDays: 3, reviewDays: 2.2 },
  { partner: 'partnerSierraNorte', title: 'Reading Glasses for Artisans', period: '2026 Q3', target: 'approved', daysAgo: 52, waitDays: 1.8, reviewDays: 1.1 },
  { partner: 'partnerCoralCoast', title: 'Diabetes Eye Clinics', period: '2026 Q2', target: 'approved', daysAgo: 128, waitDays: 5, reviewDays: 8.5 },
  { partner: 'partnerCoralCoast', title: 'Nurse Training in Refraction', period: '2026 Q3', target: 'approved', daysAgo: 40, waitDays: 2.9, reviewDays: 3.8 },
  { partner: 'partnerRukwa', title: 'Clinic Equipment Upgrade', period: '2026 Q3', target: 'approved', daysAgo: 44, waitDays: 3.3, reviewDays: 10.5 },
]

// ---------------------------------------------------------------------------

async function ensureOrganizations(bulk: BulkPartner[]) {
  const orgs = [...Object.values(ORG), ...bulk.map(({ id, name, country }) => ({ id, name, country }))]
  must(await admin.from('organizations').upsert(orgs), 'upsert organizations')
}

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

async function narrativeDocx(r: ReportName, orgName: string): Promise<Buffer> {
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

async function financialXlsx(r: ReportName, orgName: string): Promise<Buffer> {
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

/** The files a report comes with, leaving out the ones a draft still lacks. */
async function reportFiles(r: ReportName & { missing?: string[] }, orgName: string) {
  const all = [
    { kind: 'narrative' as const, name: `${slug(r.title)}-narrative.docx`, mime: DOCX_MIME, body: await narrativeDocx(r, orgName) },
    { kind: 'financial' as const, name: `${slug(r.title)}-financials.xlsx`, mime: XLSX_MIME, body: await financialXlsx(r, orgName) },
  ]
  return all.filter((f) => !r.missing?.includes(f.kind))
}

async function uploadDocs(partner: Client, r: DemoReport, reportId: string, orgId: string, orgName: string, uploaderId: string) {
  for (const f of await reportFiles(r, orgName)) {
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
function sectionText(r: ReportName, orgName: string) {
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
    // Drafts are left part-finished, so the demo shows what partners still have to do.
    if (r.missing?.includes(section)) continue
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

  if (r.followUp) {
    must(await staff.rpc('decide_report', { p_report_id: reportId, p_decision: 'changes_requested', p_comment: r.followUp.comment }), 'request changes')
    must(await admin.from('report_status_events').update({ follow_up_reasons: r.followUp.reasons })
      .eq('report_id', reportId).eq('to_status', 'changes_requested'), 'record follow-up reasons')
    if (r.target === 'changes_requested') return reportId

    must(await partner.rpc('reopen_report', { p_report_id: reportId }), 'reopen_report')
    must(await partner.rpc('submit_report', { p_report_id: reportId }), 'resubmit')
    must(await staff.rpc('start_review', { p_report_id: reportId }), 'start second review')
  }

  must(await staff.rpc('decide_report', { p_report_id: reportId, p_decision: r.target, p_comment: r.comment }), 'decide_report')
  return reportId
}

// Spread timestamps over the past months (secret key; clients can't do this).
// Walks the report's real history and gives each step its time after the one before.
async function backdate(reportId: string, r: DemoReport) {
  const DAY = 86_400_000
  const clamp = (ms: number) => new Date(Math.min(ms, Date.now() - 60_000)).toISOString()
  const created = Date.now() - r.daysAgo * DAY
  const events = must(await admin.from('report_status_events').select('id, to_status').eq('report_id', reportId).order('id'), 'read events') ?? []

  let at = created
  let secondRound = false
  let submittedAt: string | undefined
  let decidedAt: string | undefined
  for (const [i, e] of events.entries()) {
    if (i > 0) {
      if (e.to_status === 'submitting') { at += 2 * DAY; secondRound = true } // the partner reopens it
      else if (e.to_status === 'submitted') at += (secondRound ? 3 : 2) * DAY
      // Resent reports go faster: staff already know them.
      else if (e.to_status === 'under_review') at += (r.waitDays ?? 3) * (secondRound ? 0.6 : 1) * DAY
      else at += (r.reviewDays ?? 3) * (secondRound ? 0.4 : 1) * DAY
    }
    must(await admin.from('report_status_events').update({ created_at: clamp(at) }).eq('id', e.id), 'backdate event')
    if (e.to_status === 'submitted') submittedAt = clamp(at)
    if (['approved', 'rejected', 'changes_requested'].includes(e.to_status)) decidedAt = clamp(at)
  }

  // Files arrive the day after the report is started; updated_at follows the latest status change.
  must(await admin.from('report_documents').update({ created_at: clamp(created + 0.8 * DAY) }).eq('report_id', reportId), 'backdate documents')
  must(await admin.from('reports').update({ created_at: clamp(created), submitted_at: submittedAt, decided_at: decidedAt }).eq('id', reportId), 'backdate report')
  must(await admin.from('reports').update({ updated_at: clamp(at) }).eq('id', reportId), 'backdate updated_at')
}

// ---------------------------------------------------------------------------
// The other 136 partners, inserted directly (see the top of this file)
// ---------------------------------------------------------------------------

/** Runs `work` over every item, a few at a time. */
async function inParallel<T>(items: T[], work: (item: T) => Promise<void>, workers = 8) {
  const queue = [...items]
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item)
  }))
}

async function ensureBulkUsers(partners: BulkPartner[]): Promise<Map<string, string>> {
  const { data: list, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (error) throw error
  const ids = new Map(list.users.map((u) => [u.email!, u.id]))
  await inParallel(partners.filter((p) => !ids.has(p.email)), async (p) => {
    const { data, error: createErr } = await admin.auth.admin.createUser({
      email: p.email, password: randomBytes(24).toString('base64url'), email_confirm: true,
      app_metadata: { role: 'partner', organization_id: p.id, full_name: p.contact }, user_metadata: { full_name: p.contact },
    })
    if (createErr || !data.user) throw createErr ?? new Error(`could not create ${p.email}`)
    ids.set(p.email, data.user.id)
  })
  return ids
}

async function seedBulkReport(p: BulkPartner, r: BulkReport, partnerId: string, staffId: string) {
  const iso = (ms: number) => new Date(ms).toISOString()
  const reportId = randomUUID()
  const last = r.events.at(-1)!
  const lastAt = (...to: Status[]) => { const e = r.events.findLast((x) => to.includes(x.to)); return e ? iso(e.at) : null }
  const started = r.events[0]!.at
  const written = iso(Math.min(started + 0.8 * 86_400_000, Date.now() - 60_000))

  must(await admin.from('reports').insert({
    id: reportId, organization_id: p.id, title: r.title, reporting_period: r.period, status: last.to, created_by: partnerId,
    submitted_at: lastAt('submitted'),
    reviewed_by: r.events.some((e) => e.to === 'under_review') ? staffId : null,
    decided_at: last.to === 'submitting' ? null : lastAt('approved', 'rejected', 'changes_requested'), // reopening clears it
    created_at: iso(started), updated_at: iso(last.at),
  }), 'insert report')

  const text = sectionText(r, p.name)
  must(await admin.from('report_sections').insert((['summary', 'results', 'next_steps'] as const).filter((s) => !r.missing.includes(s))
    .map((section) => ({ report_id: reportId, section, body: text[section], updated_by: partnerId, updated_at: written }))), 'insert sections')

  for (const f of await reportFiles(r, p.name)) {
    const path = `${p.id}/${reportId}/${f.kind}/${f.name}`
    const up = await admin.storage.from('report-files').upload(path, f.body, { contentType: f.mime })
    if (up.error) throw new Error(`upload ${path}: ${up.error.message}`)
    must(await admin.from('report_documents').insert({
      report_id: reportId, kind: f.kind, storage_path: path, file_name: f.name, mime_type: f.mime,
      size_bytes: f.body.byteLength, uploaded_by: partnerId, created_at: written,
    }), `record ${f.name}`)
  }

  must(await admin.from('report_status_events').insert(r.events.map((e) => ({
    report_id: reportId, from_status: e.from, to_status: e.to, actor_id: e.by === 'staff' ? staffId : partnerId,
    comment: e.comment ?? null, follow_up_reasons: e.reasons ?? [], created_at: iso(e.at),
  }))), 'insert history')
}

async function reset() {
  console.log('Resetting reports and files…')
  const paths: string[] = []
  for (;;) { // Supabase returns at most 1,000 rows at a time
    const page = must(await admin.from('report_documents').select('storage_path').order('id').range(paths.length, paths.length + 999), 'list files') ?? []
    if (page.length === 0) break
    paths.push(...page.map((o) => o.storage_path))
  }
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from('report-files').remove(paths.slice(i, i + 100))
    if (error) throw new Error(`remove files: ${error.message}`)
  }
  must(await admin.from('reports').delete().neq('id', '00000000-0000-0000-0000-000000000000'), 'delete reports')
}

async function main() {
  if (process.argv.includes('--reset')) await reset()

  const bulk = bulkPartners()
  await ensureOrganizations(bulk)
  console.log('Users:')
  const ids = await ensureUsers()
  const bulkIds = await ensureBulkUsers(bulk)
  console.log(`  and ${bulk.length} more partners`)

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
  const bulkReports = bulk.flatMap((p) => p.reports.map((r) => ({ p, r })))
  console.log(`  and ${bulkReports.length} more…`)
  await inParallel(bulkReports, ({ p, r }) => seedBulkReport(p, r, bulkIds.get(p.email)!, ids.get('staff')!))
  console.log('\nDone.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
