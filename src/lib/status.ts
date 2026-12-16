import type { Database } from '@/types/database'

export type ReportStatus = Database['public']['Enums']['report_status']
export type AppRole = Database['public']['Enums']['app_role']
export type DocumentKind = Database['public']['Enums']['document_kind']

/** Display order follows the workflow. */
export const STATUS_ORDER: ReportStatus[] = [
  'submitting',
  'submitted',
  'under_review',
  'changes_requested',
  'approved',
  'rejected',
]

/** CSS token per status. The words live in the i18n catalogs, under `status.<status>`. */
export const STATUS_TOKEN: Record<ReportStatus, string> = {
  submitting: 'submitting',
  submitted: 'submitted',
  under_review: 'review',
  changes_requested: 'changes',
  approved: 'approved',
  rejected: 'rejected',
}

/** One fill per status for every chart-like mark (pipeline bar, partner bars, history durations). */
export const STATUS_FILL: Record<ReportStatus, string> = {
  submitted: 'var(--chart-submitted)',
  under_review: 'var(--chart-review)',
  approved: 'var(--chart-approved)',
  changes_requested: 'var(--chart-changes)',
  rejected: 'var(--chart-rejected)',
  submitting: 'var(--chart-submitting)',
}

/** Short, stable reference shown with every report, e.g. HSC-26Q3. */
export function reportCode(orgName: string | undefined, period: string, id: string) {
  const initials = (orgName ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join('')
    .slice(0, 3)
  const p = period.replace(/^20(\d\d)\s*/, '$1').replace(/\s+/g, '').toUpperCase()
  return `${initials || 'RPT'}-${p || id.slice(0, 4).toUpperCase()}`
}

/** Catalog key for the sentence that describes a status change (history timeline and activity feed). */
export function statusEventKey(from: ReportStatus | null, to: ReportStatus) {
  if (from === null) return 'event.started'
  if (to === 'submitted') return from === 'submitting' ? 'event.sent' : 'event.resubmitted'
  if (to === 'under_review') return 'event.reviewStarted'
  if (to === 'approved') return 'event.approved'
  if (to === 'rejected') return 'event.rejected'
  if (to === 'changes_requested') return 'event.changesRequested'
  return 'event.reopened'
}
