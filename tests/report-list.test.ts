// The reports table: filters, sorting and pages.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { filterReports, filesState, pageButtons, paginate, periodEnd, periodOptions, readListParams, sortReports } from '../src/lib/report-list.ts'
import type { ListedReport, ReportFilters, Sort } from '../src/lib/report-list.ts'

const NOW = Date.UTC(2026, 11, 23)
const ORDER = ['submitting', 'submitted', 'under_review', 'changes_requested', 'approved', 'rejected'] as const
const ANY: ReportFilters = { query: '', organization: null, country: null, period: null, files: null, updatedWithin: null }

/** A complete, approved report updated the given number of days ago. */
const report = (id: string, daysAgo: number, r: Partial<ListedReport> = {}): ListedReport => ({
  id,
  title: `Report ${id}`,
  reporting_period: '2026 Q3',
  status: 'approved',
  updated_at: new Date(NOW - daysAgo * 86_400_000).toISOString(),
  organization_id: 'org-1',
  organization: { name: 'Kaveri Vision Trust', country: 'India' },
  documents: [{ kind: 'narrative' }, { kind: 'financial' }],
  ...r,
})

const ids = (rs: ListedReport[]) => rs.map((r) => r.id).join(' ')
const filter = (rs: ListedReport[], f: Partial<ReportFilters>) => ids(filterReports(rs, { ...ANY, ...f }, (r) => `CODE-${r.id}`, NOW))
const sort = (rs: ListedReport[], key: Sort['key'], direction: Sort['direction']) => ids(sortReports(rs, { key, direction }, ORDER, 'en'))

test('each filter narrows the list, and filters combine', () => {
  const nepal = { organization_id: 'org-2', organization: { name: 'Himalaya Sight', country: 'Nepal' } }
  const rs = [
    report('a', 1),
    report('b', 20, { ...nepal, documents: [{ kind: 'narrative' }] }),
    report('c', 60, { ...nepal, reporting_period: ' 2026  q2', documents: [] }),
    report('d', 200, { documents: [{ kind: 'financial' }] }),
  ]
  assert.equal(filter(rs, {}), 'a b c d')
  assert.equal(filter(rs, { organization: 'org-2' }), 'b c')
  assert.equal(filter(rs, { country: 'India' }), 'a d')
  assert.equal(filter(rs, { period: '2026 Q2' }), 'c')
  assert.equal(filter(rs, { updatedWithin: '30' }), 'a b')
  assert.equal(filter(rs, { files: 'both' }), 'a')
  assert.equal(filter(rs, { files: 'incomplete' }), 'b c d')
  assert.equal(filter(rs, { files: 'narrativeMissing' }), 'd')
  assert.equal(filter(rs, { files: 'financialMissing' }), 'b')
  assert.equal(filter(rs, { files: 'none' }), 'c')
  assert.equal(filter(rs, { country: 'Nepal', files: 'incomplete', updatedWithin: '30' }), 'b')
})

test('search looks at title, partner, country, period and code, ignoring case and outer spaces', () => {
  const rs = [report('a', 1, { title: 'Mobile Eye Camp' }), report('b', 2, { organization: null, reporting_period: 'FY2026' })]
  for (const query of [' eye camp ', 'KAVERI', 'india', '2026 q3', 'code-a']) assert.equal(filter(rs, { query }), 'a', query)
  assert.equal(filter(rs, { query: 'fy2026' }), 'b')
})

test('sorts every column both ways', () => {
  const rs = [
    report('a', 3, { title: 'banana', status: 'rejected', documents: [] }),
    report('b', 1, { title: 'Apple', status: 'submitted', organization: { name: 'Zambezi', country: null } }),
    report('c', 2, { title: 'cherry', status: 'under_review', organization: { name: 'altiplano', country: null }, documents: [{ kind: 'financial' }] }),
  ]
  assert.equal(sort(rs, 'updated', 'desc'), 'b c a')
  assert.equal(sort(rs, 'updated', 'asc'), 'a c b')
  assert.equal(sort(rs, 'report', 'asc'), 'b a c')
  assert.equal(sort(rs, 'report', 'desc'), 'c a b')
  assert.equal(sort(rs, 'partner', 'asc'), 'c a b')
  assert.equal(sort(rs, 'status', 'asc'), 'b c a')
  assert.equal(sort(rs, 'files', 'asc'), 'a c b')
  assert.equal(sort(rs, 'files', 'desc'), 'b c a')
})

test('ties stay newest first in both directions, and the input is not reordered', () => {
  const rs = [report('old', 9), report('new', 1), report('mid', 5)]
  assert.equal(sort(rs, 'status', 'asc'), 'new mid old')
  assert.equal(sort(rs, 'status', 'desc'), 'new mid old')
  assert.equal(ids(rs), 'old new mid')
})

test('periods sort by when they end, and ones without a year go last both ways', () => {
  assert.equal(periodEnd('2026 Q2'), periodEnd('2026 H1'))
  assert.equal(periodEnd('FY2026'), periodEnd('Q4 2026'))
  assert.equal(periodEnd('spring'), null)
  const p = (id: string, reporting_period: string) => report(id, 1, { reporting_period })
  const rs = [p('x', 'spring'), p('q3', '2026 Q3'), p('q1', '2026 Q1'), p('last', '2025 Q4'), p('h1', '2026 H1')]
  assert.equal(sort(rs, 'period', 'asc'), 'last q1 h1 q3 x')
  assert.equal(sort(rs, 'period', 'desc'), 'q3 h1 q1 last x')
  assert.deepEqual(periodOptions([...rs, p('dup', '2026  q3 ')]).map((o) => o.label), ['2026 Q3', '2026 H1', '2026 Q1', '2025 Q4', 'spring'])
})

test('pages hold 15, and a page out of range is brought back in', () => {
  const items = Array.from({ length: 32 }, (_, i) => i + 1)
  const at = (n: number) => {
    const { rows, ...rest } = paginate(items, n)
    return { ...rest, count: rows.length }
  }
  assert.deepEqual(at(1), { count: 15, page: 1, pageCount: 3, from: 1, to: 15, total: 32 })
  assert.deepEqual(at(3), { count: 2, page: 3, pageCount: 3, from: 31, to: 32, total: 32 })
  assert.equal(at(99).page, 3)
  assert.equal(at(-4).page, 1)
  assert.equal(at(NaN).page, 1)
  assert.deepEqual(paginate([], 1), { rows: [], page: 1, pageCount: 1, from: 0, to: 0, total: 0 })
  assert.equal(paginate(items.slice(0, 15), 1).pageCount, 1)
})

test('page buttons keep the ends and always fill seven places', () => {
  assert.deepEqual(pageButtons(1, 3), [1, 2, 3])
  assert.deepEqual(pageButtons(1, 34), [1, 2, 3, 4, 5, 'gap', 34])
  assert.deepEqual(pageButtons(17, 34), [1, 'gap', 16, 17, 18, 'gap', 34])
  assert.deepEqual(pageButtons(31, 34), [1, 'gap', 30, 31, 32, 33, 34])
  for (let p = 1; p <= 8; p++) {
    const b = pageButtons(p, 8)
    assert.equal(b.length, 7)
    assert.ok(b.includes(p))
  }
})

test('the address bar is read safely, and partners cannot use staff-only filters', () => {
  const read = (q: string, staff = true) => readListParams(new URLSearchParams(q), staff)
  assert.deepEqual(read('').sort, { key: 'updated', direction: 'desc' })
  assert.deepEqual(read('sort=partner.desc').sort, { key: 'partner', direction: 'desc' })
  assert.deepEqual(read('sort=period').sort, { key: 'period', direction: 'desc' })
  assert.deepEqual(read('sort=nonsense.asc').sort, { key: 'updated', direction: 'desc' })
  assert.equal(read('files=nonsense&updated=8').files, null)
  assert.equal(read('updated=8').updatedWithin, null)
  const partner = read('sort=partner.asc&org=x&country=Nepal&period=2026 Q3', false)
  assert.deepEqual([partner.sort.key, partner.organization, partner.country, partner.period], ['updated', null, null, '2026 Q3'])
})

test('files state', () => {
  assert.equal(filesState([{ kind: 'narrative' }, { kind: 'narrative' }]), 'financialMissing')
})
