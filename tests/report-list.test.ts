// The reports table: filters, sorting and pages.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { filterReports, pageButtons, paginate, periodEnd, periodOptions, readListParams, sortReports } from '../src/lib/report-list.ts'
import type { ListedReport, ReportFilters, Sort } from '../src/lib/report-list.ts'

const NOW = Date.UTC(2026, 11, 23)
const ANY: ReportFilters = { query: '', organizations: [], countries: [], periods: [], updatedWithin: null }

/** An approved report updated the given number of days ago. */
const report = (id: string, daysAgo: number, r: Partial<ListedReport> = {}): ListedReport => ({
  id,
  title: `Report ${id}`,
  reporting_period: '2026 Q3',
  status: 'approved',
  updated_at: new Date(NOW - daysAgo * 86_400_000).toISOString(),
  organization_id: 'org-1',
  organization: { name: 'Kaveri Vision Trust', country: 'India' },
  ...r,
})

const ids = (rs: ListedReport[]) => rs.map((r) => r.id).join(' ')
const filter = (rs: ListedReport[], f: Partial<ReportFilters>) => ids(filterReports(rs, { ...ANY, ...f }, (r) => `CODE-${r.id}`, NOW))
const sort = (rs: ListedReport[], key: Sort['key'], direction: Sort['direction']) => ids(sortReports(rs, { key, direction }, 'en'))

test('each filter narrows the list, and filters combine', () => {
  const nepal = { organization_id: 'org-2', organization: { name: 'Himalaya Sight', country: 'Nepal' } }
  const rs = [
    report('a', 1),
    report('b', 20, nepal),
    report('c', 60, { ...nepal, reporting_period: ' 2026  q2' }),
    report('d', 200),
  ]
  assert.equal(filter(rs, {}), 'a b c d')
  assert.equal(filter(rs, { organizations: ['org-2'] }), 'b c')
  assert.equal(filter(rs, { countries: ['India'] }), 'a d')
  assert.equal(filter(rs, { periods: ['2026 Q2'] }), 'c')
  assert.equal(filter(rs, { updatedWithin: '30' }), 'a b')
  assert.equal(filter(rs, { countries: ['Nepal'], updatedWithin: '30' }), 'b')
})

test('several values in one filter widen it, while other filters still apply', () => {
  const from = (id: string, country: string | null, reporting_period = '2026 Q3') =>
    report(id, 1, { organization_id: `org-${id}`, organization: { name: id, country }, reporting_period })
  const rs = [from('a', 'India'), from('b', 'Nepal', '2026 Q2'), from('c', 'Peru'), from('d', null, '2026 Q1')]
  assert.equal(filter(rs, { countries: ['India', 'Nepal'] }), 'a b')
  assert.equal(filter(rs, { organizations: ['org-a', 'org-d'] }), 'a d')
  assert.equal(filter(rs, { periods: ['2026 Q1', '2026 Q2'] }), 'b d')
  assert.equal(filter(rs, { countries: ['India', 'Nepal'], periods: ['2026 Q1', '2026 Q2'] }), 'b')
})

test('search looks at title, partner, country, period and code, ignoring case and outer spaces', () => {
  const rs = [report('a', 1, { title: 'Mobile Eye Camp' }), report('b', 2, { organization: null, reporting_period: 'FY2026' })]
  for (const query of [' eye camp ', 'KAVERI', 'india', '2026 q3', 'code-a']) assert.equal(filter(rs, { query }), 'a', query)
  assert.equal(filter(rs, { query: 'fy2026' }), 'b')
})

test('sorts by partner, country and last update, both ways', () => {
  const org = (name: string, country: string | null) => ({ organization: { name, country } })
  const rs = [
    report('a', 3, org('Mekong', 'nepal')),
    report('b', 1, org('Zambezi', 'Zambia')),
    report('c', 2, org('altiplano', 'Bolivia')),
  ]
  assert.equal(sort(rs, 'updated', 'desc'), 'b c a')
  assert.equal(sort(rs, 'updated', 'asc'), 'a c b')
  assert.equal(sort(rs, 'partner', 'asc'), 'c a b')
  assert.equal(sort(rs, 'country', 'asc'), 'c a b')
  assert.equal(sort(rs, 'country', 'desc'), 'b a c')
  const unknown = report('x', 0, org('No country', null))
  assert.equal(sort([unknown, ...rs], 'country', 'asc'), 'c a b x')
  assert.equal(sort([unknown, ...rs], 'country', 'desc'), 'b a c x')
})

test('status sorts in workflow order', () => {
  const rs = [report('a', 1, { status: 'rejected' }), report('b', 2, { status: 'submitting' }), report('c', 3, { status: 'under_review' })]
  assert.equal(sort(rs, 'status', 'asc'), 'b c a')
  assert.equal(sort(rs, 'status', 'desc'), 'a c b')
})

test('ties stay newest first in both directions, and the input is not reordered', () => {
  const rs = [report('old', 9), report('new', 1), report('mid', 5)]
  assert.equal(sort(rs, 'country', 'asc'), 'new mid old')
  assert.equal(sort(rs, 'country', 'desc'), 'new mid old')
  assert.equal(ids(rs), 'old new mid')
})

test('quarters sort by when they end, and ones without a year go last both ways', () => {
  assert.equal(periodEnd('2026 Q2'), periodEnd('2026 H1'))
  assert.equal(periodEnd('FY2026'), periodEnd('Q4 2026'))
  assert.equal(periodEnd('spring'), null)
  const p = (id: string, reporting_period: string) => report(id, 1, { reporting_period })
  const rs = [p('x', 'spring'), p('q3', '2026 Q3'), p('q1', '2026 Q1'), p('last', '2025 Q4'), p('h1', '2026 H1')]
  assert.equal(sort(rs, 'quarter', 'asc'), 'last q1 h1 q3 x')
  assert.equal(sort(rs, 'quarter', 'desc'), 'q3 h1 q1 last x')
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
  assert.deepEqual(read('sort=country').sort, { key: 'country', direction: 'asc' })
  for (const key of ['report', 'period', 'files']) assert.deepEqual(read(`sort=${key}.asc`).sort, { key: 'updated', direction: 'desc' }, key)
  assert.deepEqual(read('sort=nonsense.asc').sort, { key: 'updated', direction: 'desc' })
  assert.equal(read('updated=8').updatedWithin, null)
  const partner = read('sort=partner.asc&org=x&country=Nepal&quarter=2026 Q3', false)
  assert.equal(read('sort=country.asc', false).sort.key, 'updated')
  assert.deepEqual([partner.sort.key, partner.organizations, partner.countries, partner.periods], ['updated', [], [], ['2026 Q3']])
  assert.deepEqual(read('country=India&country=Nepal&country=India&country=').countries, ['India', 'Nepal'])
  assert.deepEqual(read('').periods, [])
})
