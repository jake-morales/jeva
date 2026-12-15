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

export const STATUS_META: Record<
  ReportStatus,
  { label: string; short: string; description: string; partnerNext: string; staffNext: string; token: string }
> = {
  submitting: {
    label: 'Submitting',
    short: 'Draft',
    description: 'Draft. Files can still be added or removed.',
    partnerNext: 'Attach a narrative and a financial report, then send it for review.',
    staffNext: 'Waiting for the partner to send it.',
    token: 'submitting',
  },
  submitted: {
    label: 'Submitted',
    short: 'Submitted',
    description: 'Sent to the foundation and waiting for a reviewer.',
    partnerNext: 'Nothing to do. A reviewer will pick it up soon.',
    staffNext: 'Start the review to let the partner know it is being read.',
    token: 'submitted',
  },
  under_review: {
    label: 'Under review',
    short: 'In review',
    description: 'A staff member is reading it.',
    partnerNext: 'Nothing to do. You will see the decision here.',
    staffNext: 'Approve, reject, or request changes with a comment.',
    token: 'review',
  },
  changes_requested: {
    label: 'Changes requested',
    short: 'Changes',
    description: 'The reviewer asked for an update.',
    partnerNext: 'Read the reviewer’s comment, reopen the report, update the files and send it again.',
    staffNext: 'Waiting for the partner to update and resend.',
    token: 'changes',
  },
  approved: {
    label: 'Approved',
    short: 'Approved',
    description: 'Accepted by the foundation.',
    partnerNext: 'Done. No further action needed.',
    staffNext: 'Approved. The partner can see your decision and comment.',
    token: 'approved',
  },
  rejected: {
    label: 'Rejected',
    short: 'Rejected',
    description: 'Not accepted. See the reviewer’s comment.',
    partnerNext: 'Read the reviewer’s comment. Start a new report if asked.',
    staffNext: 'Rejected. The partner can see your comment.',
    token: 'rejected',
  },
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

export const ROLE_LABEL: Record<AppRole, string> = {
  partner: 'Partner',
  staff: 'Staff',
  admin: 'Admin',
}

export const KIND_LABEL: Record<DocumentKind, string> = {
  narrative: 'Narrative',
  financial: 'Financial report',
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

/** "sent it for review", "requested changes"… used by the history timeline and activity feed. */
export function statusVerb(from: ReportStatus | null, to: ReportStatus) {
  if (from === null) return 'started the report'
  if (to === 'submitted') return from === 'submitting' ? 'sent it for review' : 'resubmitted it'
  if (to === 'under_review') return 'started the review'
  if (to === 'approved') return 'approved it'
  if (to === 'rejected') return 'rejected it'
  if (to === 'changes_requested') return 'requested changes'
  return 'reopened it to make changes'
}
