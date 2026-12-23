// How the reports table is filtered, sorted and split into pages.
// No React or Supabase in here, so `npm test` can run it.
import type { DocumentKind, ReportStatus } from '@/lib/status'

export const PAGE_SIZE = 15

export const SORT_KEYS = ['report', 'partner', 'period', 'status', 'files', 'updated'] as const
export type SortKey = (typeof SORT_KEYS)[number]
export type SortDirection = 'asc' | 'desc'
export interface Sort {
  key: SortKey
  direction: SortDirection
}

export const DEFAULT_SORT: Sort = { key: 'updated', direction: 'desc' }

/** Where a column starts when first chosen: newest first for time, A to Z (or first step first) for the rest. */
export const FIRST_DIRECTION: Record<SortKey, SortDirection> = {
  report: 'asc',
  partner: 'asc',
  period: 'desc',
  status: 'asc',
  files: 'asc',
  updated: 'desc',
}

/** Which files a report has. In sort order: the least complete first. */
export const FILES_STATES = ['none', 'narrativeMissing', 'financialMissing', 'both'] as const
export type FilesState = (typeof FILES_STATES)[number]
/** `incomplete` is any report that still needs a file. */
export const FILES_FILTERS = ['both', 'incomplete', 'narrativeMissing', 'financialMissing', 'none'] as const
export type FilesFilter = (typeof FILES_FILTERS)[number]

/** "Updated in the last N days". */
export const UPDATED_WITHIN = ['7', '30', '90'] as const
export type UpdatedWithin = (typeof UPDATED_WITHIN)[number]

export interface ListedReport {
  id: string
  title: string
  reporting_period: string
  status: ReportStatus
  updated_at: string
  organization_id: string
  organization: { name: string; country: string | null } | null
  documents: { kind: DocumentKind }[]
}

/** Everything that narrows the table except the status tabs. Null means "any". */
export interface ReportFilters {
  query: string
  organization: string | null
  country: string | null
  period: string | null
  files: FilesFilter | null
  updatedWithin: UpdatedWithin | null
}

export function filesState(documents: { kind: DocumentKind }[]): FilesState {
  const narrative = documents.some((d) => d.kind === 'narrative')
  const financial = documents.some((d) => d.kind === 'financial')
  if (narrative && financial) return 'both'
  if (narrative) return 'financialMissing'
  return financial ? 'narrativeMissing' : 'none'
}

/** Partners type the period themselves, so "2026 q3" and "2026  Q3" have to count as one. */
export const periodKey = (period: string) => period.trim().replace(/\s+/g, ' ').toUpperCase()

/**
 * Places a period in time by when it ends, as months since year 0: 2026 Q2 and 2026 H1 both end in June.
 * A year with no quarter or half ends in December. Null when there is no year to go by.
 */
export function periodEnd(period: string): number | null {
  const key = periodKey(period)
  const year = key.match(/(?:19|20)\d\d/)?.[0]
  if (!year) return null
  const quarter = key.match(/Q([1-4])(?!\d)/)?.[1]
  const half = key.match(/H([12])(?!\d)/)?.[1]
  return Number(year) * 12 + (quarter ? Number(quarter) * 3 : half ? Number(half) * 6 : 12)
}

type Compare<T> = (a: T, b: T) => number

/** Values that can't be placed go last, whichever way the column is sorted. */
function nullsLast<T>(a: T | null, b: T | null, compare: Compare<T>) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
  return compare(a, b)
}

const collators = new Map<string, Intl.Collator>()
/** Alphabetical the way the reader's language does it, ignoring case, with 2 before 10. */
export function compareText(language: string): Compare<string> {
  let c = collators.get(language)
  if (!c) collators.set(language, (c = new Intl.Collator(language, { sensitivity: 'base', numeric: true })))
  return c.compare
}

/** The periods in use, newest first, each written as it was first typed. */
export function periodOptions(reports: ListedReport[]) {
  const labels = new Map<string, string>()
  for (const r of reports) {
    const key = periodKey(r.reporting_period)
    if (!labels.has(key)) labels.set(key, r.reporting_period.trim())
  }
  const text = compareText('en')
  return [...labels]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => nullsLast(periodEnd(a.value), periodEnd(b.value), (x, y) => y - x) || text(a.value, b.value))
}

export function filterReports<T extends ListedReport>(reports: T[], f: ReportFilters, codeOf: (r: T) => string, now = Date.now()) {
  const q = f.query.trim().toLowerCase()
  const since = f.updatedWithin === null ? null : now - Number(f.updatedWithin) * 86_400_000
  return reports.filter((r) => {
    if (f.organization !== null && r.organization_id !== f.organization) return false
    if (f.country !== null && r.organization?.country !== f.country) return false
    if (f.period !== null && periodKey(r.reporting_period) !== f.period) return false
    if (since !== null && new Date(r.updated_at).getTime() < since) return false
    if (f.files !== null) {
      const state = filesState(r.documents)
      if (f.files === 'incomplete' ? state === 'both' : state !== f.files) return false
    }
    return (
      !q ||
      [r.title, r.reporting_period, r.organization?.name, r.organization?.country, codeOf(r)].some((s) => s?.toLowerCase().includes(q))
    )
  })
}

/** Sorted copy. Rows that tie on the chosen column stay newest first. */
export function sortReports<T extends ListedReport>(reports: T[], sort: Sort, statusOrder: readonly ReportStatus[], language: string) {
  const text = compareText(language)
  const sign = sort.direction === 'asc' ? 1 : -1
  const updated: Compare<T> = (a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()

  const by: Record<SortKey, Compare<T>> = {
    report: (a, b) => sign * text(a.title, b.title),
    partner: (a, b) => nullsLast(a.organization?.name ?? null, b.organization?.name ?? null, (x, y) => sign * text(x, y)),
    period: (a, b) =>
      nullsLast(periodEnd(a.reporting_period), periodEnd(b.reporting_period), (x, y) => sign * (x - y)) ||
      sign * text(periodKey(a.reporting_period), periodKey(b.reporting_period)),
    status: (a, b) => sign * (statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status)),
    files: (a, b) => sign * (FILES_STATES.indexOf(filesState(a.documents)) - FILES_STATES.indexOf(filesState(b.documents))),
    updated: (a, b) => sign * updated(a, b),
  }
  return [...reports].sort((a, b) => by[sort.key](a, b) || updated(b, a) || (a.id < b.id ? -1 : 1))
}

export interface Page<T> {
  rows: T[]
  /** The page shown, from 1. A page past the end (the list shrank, or an old link) becomes the last one. */
  page: number
  pageCount: number
  /** Position of the first and last row shown, from 1. Both 0 when there is nothing. */
  from: number
  to: number
  total: number
}

export function paginate<T>(items: T[], requested: number, size = PAGE_SIZE): Page<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / size))
  const page = Math.min(Math.max(1, Math.trunc(requested) || 1), pageCount)
  const start = (page - 1) * size
  const rows = items.slice(start, start + size)
  return { rows, page, pageCount, from: rows.length ? start + 1 : 0, to: start + rows.length, total: items.length }
}

/** Page buttons to show: the ends and the current page's neighbours, with 'gap' where pages are skipped. */
export function pageButtons(page: number, pageCount: number): (number | 'gap')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1)
  // Always seven items, so Next doesn't move under the pointer.
  if (page <= 4) return [1, 2, 3, 4, 5, 'gap', pageCount]
  if (page >= pageCount - 3) return [1, 'gap', ...[4, 3, 2, 1, 0].map((n) => pageCount - n)]
  return [1, 'gap', page - 1, page, page + 1, 'gap', pageCount]
}

const oneOf = <T extends string>(options: readonly T[], value: string | null): T | null => options.find((o) => o === value) ?? null

/** Reads the table's state from the address bar. Anything unrecognised is ignored. */
export function readListParams(params: URLSearchParams, staff: boolean) {
  const [key, direction] = (params.get('sort') ?? '').split('.')
  const sortKey = oneOf(SORT_KEYS, key ?? null)
  const sort: Sort =
    sortKey && (staff || sortKey !== 'partner')
      ? { key: sortKey, direction: oneOf(['asc', 'desc'], direction ?? null) ?? FIRST_DIRECTION[sortKey] }
      : DEFAULT_SORT
  return {
    sort,
    page: Number(params.get('page') ?? 1),
    organization: staff ? params.get('org') : null,
    country: staff ? params.get('country') : null,
    period: params.get('period'),
    files: oneOf(FILES_FILTERS, params.get('files')),
    updatedWithin: oneOf(UPDATED_WITHIN, params.get('updated')),
  }
}
