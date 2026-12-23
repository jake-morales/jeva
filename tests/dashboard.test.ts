// The dashboard's numbers, from hand-made reports small enough to check by eye.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { median, summarize } from '../src/lib/dashboard.ts'
import type { DashboardReport } from '../src/lib/dashboard.ts'

type Event = DashboardReport['report_status_events'][number]

/** An event on a given day (fractions allowed). */
const on = (day: number, to_status: Event['to_status'], follow_up_reasons: Event['follow_up_reasons'] = []): Event => ({
  to_status,
  follow_up_reasons,
  created_at: new Date(Date.UTC(2026, 0, 1) + day * 86_400_000).toISOString(),
})

const report = (organization_id: string, r: Partial<DashboardReport>): DashboardReport => ({
  organization_id,
  submitted_at: '2026-01-01T00:00:00Z',
  report_sections: [{ section: 'summary' }, { section: 'results' }, { section: 'next_steps' }],
  report_documents: [{ kind: 'narrative' }, { kind: 'financial' }],
  report_status_events: [],
  ...r,
})

const counts = (ranked: { key: string; count: number }[]) => ranked.map((r) => `${r.key} ${r.count}`)

test('median of odd, even and empty lists', () => {
  assert.equal(median([9, 1, 2]), 2)
  assert.equal(median([4, 1, 2, 3]), 2.5)
  assert.equal(median([]), null)
})

test('a partner is not submitted while any report is unsent, and missing parts are ranked', () => {
  const { compliance } = summarize(
    [{ id: 'sent' }, { id: 'draft' }, { id: 'both' }],
    [
      report('sent', {}),
      report('draft', { submitted_at: null, report_documents: [{ kind: 'narrative' }], report_sections: [{ section: 'summary' }, { section: 'results' }] }),
      report('both', {}),
      report('both', { submitted_at: null, report_documents: [{ kind: 'narrative' }, { kind: 'narrative' }] }),
    ],
  )
  assert.equal(compliance.partners, 3)
  assert.equal(compliance.notSubmitted, 2)
  assert.deepEqual(counts(compliance.missing), ['financial 2', 'next_steps 1', 'summary 0', 'results 0', 'narrative 0'])
})

test('a partner with no reports is missing everything', () => {
  const { compliance } = summarize([{ id: 'new' }], [])
  assert.equal(compliance.notSubmitted, 1)
  assert.ok(compliance.missing.every((p) => p.count === 1))
})

test('a report reopened for changes was still submitted', () => {
  const { compliance } = summarize([{ id: 'a' }], [report('a', { report_documents: [], report_status_events: [on(0, 'submitting')] })])
  assert.equal(compliance.notSubmitted, 0)
})

test('follow-ups count each report and reason once, out of decided reports only', () => {
  const { quality } = summarize(
    [],
    [
      report('a', { report_status_events: [on(0, 'under_review'), on(1, 'approved')] }),
      report('a', { report_status_events: [on(0, 'under_review')] }), // no decision yet
      report('a', {
        report_status_events: [
          on(0, 'changes_requested', ['narrative_detail', 'wrong_period']),
          on(1, 'changes_requested', ['narrative_detail']),
          on(2, 'approved'),
        ],
      }),
      report('a', { report_status_events: [on(0, 'changes_requested')] }),
    ],
  )
  assert.equal(quality.reviewed, 3)
  assert.equal(quality.followedUp, 2)
  assert.equal(quality.withoutReason, 1)
  assert.deepEqual(counts(quality.reasons).slice(0, 3), ['narrative_detail 1', 'wrong_period 1', 'financial_totals 0'])
})

test('waits and review times cover every round', () => {
  const { efficiency } = summarize(
    [],
    [
      report('a', {
        report_status_events: [
          on(0, 'submitting'), on(1, 'submitted'), on(3, 'under_review'), on(6.5, 'changes_requested'),
          on(8, 'submitting'), on(9, 'submitted'), on(13, 'under_review'), on(13.5, 'approved'),
        ],
      }),
      report('a', { report_status_events: [on(0, 'submitted'), on(3, 'under_review'), on(43, 'rejected')] }),
      report('a', { report_status_events: [on(0, 'submitted')] }), // still waiting
    ],
  )
  const DAY = 86_400_000
  assert.equal(efficiency.started, 3)
  assert.equal(efficiency.medianWait, 3 * DAY)
  assert.equal(efficiency.decided, 3)
  assert.equal(efficiency.medianDuration, 3.5 * DAY)
  // 0.5, 3.5 and 40 days, one entry per day up to the longest. 3.5 reads as "4 days" on the page, so it counts as 4.
  assert.equal(efficiency.byDay.length, 41)
  assert.deepEqual(efficiency.byDay.filter((d) => d.count > 0).map((d) => [d.days, d.count]), [[1, 1], [4, 1], [40, 1]])
  assert.deepEqual(efficiency.byDay.filter((d) => d.isMedian).map((d) => d.days), [4])
})
