import { useMemo, useRef } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronsUpDown, Plus, Search, X } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'

import { useAuth, isStaffRole } from '@/lib/auth'
import { serverErrorMessage } from '@/lib/server-errors'
import { useOrganizations, useReports, type ReportListItem } from '@/lib/queries'
import {
  DEFAULT_SORT,
  FILES_FILTERS,
  FIRST_DIRECTION,
  UPDATED_WITHIN,
  compareText,
  filesState,
  filterReports,
  paginate,
  periodOptions,
  readListParams,
  sortReports,
  type Sort,
  type SortKey,
} from '@/lib/report-list'
import { reportCode, STATUS_ORDER, type ReportStatus } from '@/lib/status'
import { timeAgo, formatDate } from '@/lib/format'
import { currentLanguage } from '@/i18n'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/app-shell'
import { StatusBadge } from '@/components/status-badge'
import { TablePagination } from '@/components/table-pagination'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

type FilterKey = 'needs_review' | 'needs_you' | 'all' | ReportStatus

interface FilterDef {
  key: FilterKey
  label: ParseKeys
  match: (s: ReportStatus) => boolean
}

const STAFF_FILTERS: FilterDef[] = [
  { key: 'needs_review', label: 'reports.filter.needsReview', match: (s) => s === 'submitted' || s === 'under_review' },
  { key: 'all', label: 'reports.filter.all', match: () => true },
  { key: 'submitted', label: 'status.submitted.label', match: (s) => s === 'submitted' },
  { key: 'under_review', label: 'status.under_review.label', match: (s) => s === 'under_review' },
  { key: 'changes_requested', label: 'status.changes_requested.label', match: (s) => s === 'changes_requested' },
  { key: 'approved', label: 'status.approved.label', match: (s) => s === 'approved' },
  { key: 'rejected', label: 'status.rejected.label', match: (s) => s === 'rejected' },
  { key: 'submitting', label: 'reports.filter.drafts', match: (s) => s === 'submitting' },
]

const PARTNER_FILTERS: FilterDef[] = [
  { key: 'all', label: 'reports.filter.all', match: () => true },
  { key: 'needs_you', label: 'reports.filter.needsYou', match: (s) => s === 'submitting' || s === 'changes_requested' },
  { key: 'submitted', label: 'reports.filter.withFoundation', match: (s) => s === 'submitted' || s === 'under_review' },
  { key: 'approved', label: 'status.approved.label', match: (s) => s === 'approved' },
  { key: 'rejected', label: 'status.rejected.label', match: (s) => s === 'rejected' },
]

const codeOf = (r: ReportListItem) => reportCode(r.organization?.name, r.reporting_period, r.id)

export default function ReportsPage() {
  const { t } = useTranslation()
  const { profile } = useAuth()
  const staff = isStaffRole(profile?.role)
  const tabs = staff ? STAFF_FILTERS : PARTNER_FILTERS
  const { data: reports, isLoading, error } = useReports()
  const { data: orgs } = useOrganizations()
  const navigate = useNavigate()
  const { search } = useLocation()
  const tableRef = useRef<HTMLDivElement>(null)
  const language = currentLanguage()

  // The address bar holds the tab, search, filters, sort and page, so a view survives a reload and can be shared.
  const [params, setParams] = useSearchParams()
  const tab = tabs.find((f) => f.key === params.get('filter')) ?? tabs[0]!
  const query = params.get('q') ?? ''
  const { sort, page: requestedPage, organization, country, period, files, updatedWithin } = useMemo(
    () => readListParams(params, staff),
    [params, staff],
  )
  const narrowed = [query, organization, country, period, files, updatedWithin].some(Boolean)

  /** Null removes a parameter. Any change to what is listed goes back to page 1. */
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries({ page: null, ...changes })) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const clearFilters = () => update({ q: null, org: null, country: null, period: null, files: null, updated: null })

  const toggleSort = (key: SortKey) => {
    const direction = sort.key !== key ? FIRST_DIRECTION[key] : sort.direction === 'asc' ? 'desc' : 'asc'
    const isDefault = key === DEFAULT_SORT.key && direction === DEFAULT_SORT.direction
    update({ sort: isDefault ? null : `${key}.${direction}` })
  }

  const goToPage = (page: number) => {
    update({ page: page === 1 ? null : String(page) })
    const table = tableRef.current
    if (table && table.getBoundingClientRect().top < 0) table.scrollIntoView({ block: 'start' })
  }

  // Everything but the tab, so each tab's count says what choosing it would show.
  const scoped = useMemo(
    () => filterReports(reports ?? [], { query, organization, country, period, files, updatedWithin }, codeOf),
    [reports, query, organization, country, period, files, updatedWithin],
  )
  const sorted = useMemo(
    () => sortReports(scoped.filter((r) => tab.match(r.status)), sort, STATUS_ORDER, language),
    [scoped, tab, sort, language],
  )
  const page = paginate(sorted, requestedPage)

  const countries = useMemo(
    () => [...new Set(orgs?.map((o) => o.country).filter((c) => c !== null))].sort(compareText(language)),
    [orgs, language],
  )
  const partners = orgs?.filter((o) => !country || o.country === country) ?? []
  const periods = useMemo(() => periodOptions(reports ?? []), [reports])

  const chooseCountry = (value: string | null) => {
    // A partner from another country would leave the table empty.
    const keepsPartner = !value || orgs?.find((o) => o.id === organization)?.country === value
    update(keepsPartner ? { country: value } : { country: value, org: null })
  }

  const columnCount = staff ? 6 : 5
  const head = (key: SortKey, className?: string) => (
    <SortableHead label={t(`reports.column.${key}`)} sort={sort} sortKey={key} onSort={toggleSort} className={className} />
  )

  return (
    <>
      <PageHeader
        title={t('reports.title')}
        description={
          staff
            ? t('reports.staffDescription')
            : t('reports.partnerDescription', { organization: profile?.organization?.name ?? t('common.yourOrganization') })
        }
        actions={
          !staff && (
            <Button asChild>
              <Link to="/reports/new">
                <Plus className="size-4" aria-hidden /> {t('reports.new')}
              </Link>
            </Button>
          )
        }
      >
        <div className="-mb-5 mt-5 flex gap-5 overflow-x-auto" role="tablist" aria-label={t('reports.filterByStatus')}>
          {tabs.map((f) => {
            const count = scoped.filter((r) => f.match(r.status)).length
            const selected = f.key === tab.key
            return (
              <button
                key={f.key}
                role="tab"
                aria-selected={selected}
                onClick={() => update({ filter: f.key === tabs[0]!.key ? null : f.key })}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
                  selected && 'border-primary text-foreground',
                )}
              >
                {t(f.label)}
                <span
                  className={cn(
                    'tabular rounded-full bg-muted px-1.5 text-xs text-muted-foreground',
                    selected && 'bg-accent text-accent-foreground',
                  )}
                >
                  {isLoading ? '–' : count}
                </span>
              </button>
            )
          })}
        </div>
      </PageHeader>

      <div className="px-5 py-5 md:px-8">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(e) => update({ q: e.target.value })}
              placeholder={staff ? t('reports.searchStaff') : t('reports.searchPartner')}
              aria-label={t('reports.searchLabel')}
              className="pl-8"
            />
          </div>
          {staff && (
            <>
              <FilterSelect
                label={t('reports.filterByPartner')}
                anyLabel={t('reports.allPartners')}
                value={organization}
                options={partners.map((o) => ({ value: o.id, label: o.name }))}
                onChange={(v) => update({ org: v })}
              />
              <FilterSelect
                label={t('reports.filterByCountry')}
                anyLabel={t('reports.allCountries')}
                value={country}
                options={countries.map((c) => ({ value: c, label: c }))}
                onChange={chooseCountry}
              />
            </>
          )}
          <FilterSelect
            label={t('reports.filterByPeriod')}
            anyLabel={t('reports.anyPeriod')}
            value={period}
            options={periods}
            onChange={(v) => update({ period: v })}
          />
          <FilterSelect
            label={t('reports.filterByFiles')}
            anyLabel={t('reports.anyFiles')}
            value={files}
            options={FILES_FILTERS.map((f) => ({ value: f, label: t(`reports.files.${f}`) }))}
            onChange={(v) => update({ files: v })}
          />
          <FilterSelect
            label={t('reports.filterByUpdated')}
            anyLabel={t('reports.anyTime')}
            value={updatedWithin}
            options={UPDATED_WITHIN.map((days) => ({ value: days, label: t('reports.updatedWithin', { days }) }))}
            onChange={(v) => update({ updated: v })}
          />
          {narrowed && (
            <Button variant="ghost" className="text-muted-foreground" onClick={clearFilters}>
              <X aria-hidden /> {t('reports.clearFilters')}
            </Button>
          )}
        </div>

        {error ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            {t('reports.loadFailed', { message: serverErrorMessage(error.message) })}
          </p>
        ) : (
          <div ref={tableRef} className="scroll-mt-4 overflow-hidden rounded-lg border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  {head('report', 'min-w-64')}
                  {staff && head('partner')}
                  {head('period')}
                  {head('status')}
                  {head('files')}
                  {head('updated', 'text-right')}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading &&
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={columnCount}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {!isLoading &&
                  page.rows.map((r) => (
                    <ReportRow key={r.id} report={r} staff={staff} listSearch={search} onOpen={() => navigate(`/reports/${r.id}`, { state: { listSearch: search } })} />
                  ))}
                {!isLoading && page.total === 0 && (
                  <TableRow>
                    <TableCell colSpan={columnCount} className="py-12 text-center">
                      <EmptyState staff={staff} filtered={(reports?.length ?? 0) > 0} onClear={narrowed ? clearFilters : undefined} />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            {!isLoading && page.total > 0 && <TablePagination page={page} onPage={goToPage} />}
          </div>
        )}
      </div>
    </>
  )
}

function SortableHead({
  label,
  sort,
  sortKey,
  onSort,
  className,
}: {
  label: string
  sort: Sort
  sortKey: SortKey
  onSort: (key: SortKey) => void
  className?: string
}) {
  const active = sort.key === sortKey
  const Icon = !active ? ChevronsUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
  return (
    <TableHead className={className} aria-sort={!active ? undefined : sort.direction === 'asc' ? 'ascending' : 'descending'}>
      <Button
        variant="ghost"
        size="sm"
        className={cn('-mx-1.5 px-1.5 text-sm hover:bg-muted', active ? 'text-foreground' : 'text-muted-foreground')}
        onClick={() => onSort(sortKey)}
      >
        {label}
        <Icon aria-hidden className={cn(active ? 'text-primary' : 'opacity-60')} />
      </Button>
    </TableHead>
  )
}

// Radix Select has no empty value, so "any" stands in for it. Ids, countries and periods are never this.
const ANY = '__any'

function FilterSelect({
  label,
  anyLabel,
  value,
  options,
  onChange,
}: {
  label: string
  anyLabel: string
  value: string | null
  options: { value: string; label: string }[]
  onChange: (value: string | null) => void
}) {
  return (
    <Select value={value ?? ANY} onValueChange={(v) => onChange(v === ANY ? null : v)}>
      <SelectTrigger aria-label={label} className={cn('max-w-56', value && 'border-primary/40 bg-accent text-accent-foreground')}>
        {/* The filter's name stands in while the options load, or if the address bar names one that's gone. */}
        <SelectValue>{value === null ? anyLabel : (options.find((o) => o.value === value)?.label ?? label)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>{anyLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ReportRow({ report: r, staff, listSearch, onOpen }: { report: ReportListItem; staff: boolean; listSearch: string; onOpen: () => void }) {
  const { t } = useTranslation()
  const files = filesState(r.documents)
  const needsPartner = !staff && (r.status === 'submitting' || r.status === 'changes_requested')
  return (
    <TableRow className="cursor-pointer" onClick={onOpen}>
      <TableCell>
        <Link
          to={`/reports/${r.id}`}
          state={{ listSearch }}
          className="font-medium text-foreground hover:text-primary focus-visible:underline focus-visible:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          {r.title}
        </Link>
        <div className="tabular mt-0.5 font-mono text-xs text-muted-foreground">
          {codeOf(r)}
          {needsPartner && (
            <span className="ml-2 font-sans font-medium" style={{ color: 'var(--status-changes-fg)' }}>
              · {t('reports.filter.needsYou')}
            </span>
          )}
        </div>
      </TableCell>
      {staff && (
        <TableCell>
          <div className="text-sm">{r.organization?.name}</div>
          <div className="text-xs text-muted-foreground">{r.organization?.country}</div>
        </TableCell>
      )}
      <TableCell className="tabular whitespace-nowrap">{r.reporting_period}</TableCell>
      <TableCell>
        <StatusBadge status={r.status} />
      </TableCell>
      <TableCell className="whitespace-nowrap text-sm">
        <span
          className={files === 'both' ? 'text-muted-foreground' : 'font-medium'}
          style={files === 'both' ? undefined : { color: 'var(--status-changes-fg)' }}
        >
          {t(`reports.files.${files}`)}
        </span>
      </TableCell>
      <TableCell className="text-right whitespace-nowrap text-muted-foreground" title={formatDate(r.updated_at)}>
        {timeAgo(r.updated_at)}
      </TableCell>
    </TableRow>
  )
}

function EmptyState({ staff, filtered, onClear }: { staff: boolean; filtered: boolean; onClear?: () => void }) {
  const { t } = useTranslation()
  if (filtered)
    return (
      <div>
        <p className="text-sm text-muted-foreground">{t('reports.empty.filtered')}</p>
        {onClear && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onClear}>
            {t('reports.clearFilters')}
          </Button>
        )}
      </div>
    )
  return staff ? (
    <p className="text-sm text-muted-foreground">{t('reports.empty.staff')}</p>
  ) : (
    <div>
      <p className="text-sm font-medium">{t('reports.empty.partnerTitle')}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t('reports.empty.partnerBody')}</p>
      <Button asChild className="mt-4" size="sm">
        <Link to="/reports/new">
          <Plus className="size-4" aria-hidden /> {t('reports.new')}
        </Link>
      </Button>
    </div>
  )
}

