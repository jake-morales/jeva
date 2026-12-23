// The numbers on the staff dashboard, worked out from reports and their history.
// No React or Supabase in here, so `npm test` can run it.
import { SECTIONS, type SectionKey } from './report-draft.ts'
import type { DocumentKind, ReportStatus } from '@/lib/status'
import type { Database } from '@/types/database'

export type FollowUpReason = Database['public']['Enums']['follow_up_reason']

/** Everything a report needs before it can be sent: the written sections, then the files. */
export type ReportPart = SectionKey | DocumentKind
const PARTS: ReportPart[] = [...SECTIONS, 'narrative', 'financial']

const REASONS: FollowUpReason[] = ['narrative_detail', 'financial_totals', 'results_numbers', 'wrong_period', 'next_steps_unclear']

export interface DashboardReport {
  organization_id: string
  /** Set the first time a report is sent. Reopening it for changes does not clear it. */
  submitted_at: string | null
  report_sections: { section: SectionKey }[] // only the ones with text in them
  report_documents: { kind: DocumentKind }[]
  report_status_events: { to_status: ReportStatus; created_at: string; follow_up_reasons: FollowUpReason[] }[] // oldest first
}

export interface Ranked<K extends string> {
  key: K
  count: number
}

export interface DurationBin {
  /** Days, rounded the way formatDuration rounds them, inclusive. The last bin has no upper end. */
  from: number
  to: number | null
  count: number
  hasMedian: boolean
}

const DAY = 86_400_000
const BIN_DAYS = 2
const BINS = 7

export function median(xs: number[]) {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/** Most common first; ties keep the order of `keys`. */
function rank<K extends string>(keys: K[], sets: Set<K>[]): Ranked<K>[] {
  return keys.map((key) => ({ key, count: sets.filter((s) => s.has(key)).length })).sort((a, b) => b.count - a.count)
}

/** Partners with a report they started but never sent, or with no report at all, and what those reports lack. */
function compliance<Org extends { id: string }>(partners: Org[], reports: DashboardReport[]) {
  const notSubmitted: Org[] = []
  const missing: Set<ReportPart>[] = []
  for (const partner of partners) {
    const own = reports.filter((r) => r.organization_id === partner.id)
    const unsent = own.filter((r) => r.submitted_at === null)
    if (own.length > 0 && unsent.length === 0) continue
    notSubmitted.push(partner)
    missing.push(
      new Set(
        PARTS.filter(
          (part) =>
            own.length === 0 ||
            unsent.some((r) => !r.report_sections.some((s) => s.section === part) && !r.report_documents.some((d) => d.kind === part)),
        ),
      ),
    )
  }
  return { partners: partners.length, notSubmitted, missing: rank(PARTS, missing) }
}

const isDecision = (s: ReportStatus) => s === 'approved' || s === 'rejected' || s === 'changes_requested'

/** Of the reports staff have decided on, how many were ever sent back, and why. */
function followUps(reports: DashboardReport[]) {
  const reviewed = reports.filter((r) => r.report_status_events.some((e) => isDecision(e.to_status)))
  const sentBack = reviewed
    .map((r) => r.report_status_events.filter((e) => e.to_status === 'changes_requested'))
    .filter((events) => events.length > 0)
  const reasons = sentBack.map((events) => new Set(events.flatMap((e) => e.follow_up_reasons)))
  return {
    reviewed: reviewed.length,
    followedUp: sentBack.length,
    reasons: rank(REASONS, reasons),
    withoutReason: reasons.filter((r) => r.size === 0).length,
  }
}

/** Every round of review counts, so a report that was sent back and resent adds two. */
function reviews(reports: DashboardReport[]) {
  const waits: number[] = []
  const durations: number[] = []
  for (const { report_status_events: events } of reports) {
    events.forEach((event, i) => {
      const previous = events[i - 1]
      if (!previous) return
      const ms = Date.parse(event.created_at) - Date.parse(previous.created_at)
      if (previous.to_status === 'submitted' && event.to_status === 'under_review') waits.push(ms)
      if (previous.to_status === 'under_review' && isDecision(event.to_status)) durations.push(ms)
    })
  }
  const binOf = (ms: number) => Math.min(BINS - 1, Math.floor(Math.round(ms / DAY) / BIN_DAYS))
  const medianDuration = median(durations)
  const bins: DurationBin[] = Array.from({ length: BINS }, (_, i) => ({
    from: i * BIN_DAYS,
    to: i === BINS - 1 ? null : (i + 1) * BIN_DAYS - 1,
    count: durations.filter((d) => binOf(d) === i).length,
    hasMedian: medianDuration !== null && binOf(medianDuration) === i,
  }))
  return { started: waits.length, medianWait: median(waits), decided: durations.length, medianDuration, bins }
}

export function summarize<Org extends { id: string }>(partners: Org[], reports: DashboardReport[]) {
  return { compliance: compliance(partners, reports), reviews: reviews(reports), followUps: followUps(reports) }
}
