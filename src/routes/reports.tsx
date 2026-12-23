import { useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown, Plus, Search, X } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'

import { useAuth, isStaffRole } from '@/lib/auth'
import { serverErrorMessage } from '@/lib/server-errors'
import { useOrganizations, useReports, type ReportListItem } from '@/lib/queries'
import {
  DEFAULT_SORT,
  FIRST_DIRECTION,
  UPDATED_WITHIN,
  compareText,
  filterReports,
  paginate,
  periodOptions,
  readListParams,
  sortReports,
  type Sort,
  type SortKey,
} from '@/lib/report-list'
import { reportCode, type ReportStatus } from '@/lib/status'
import { timeAgo, formatDate } from '@/lib/format'
import { currentLanguage } from '@/i18n'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/app-shell'
import { StatusBadge } from '@/components/status-badge'
import { TablePagination } from '@/components/table-pagination'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
  const { sort, page: requestedPage, organizations, countries, periods, updatedWithin } = useMemo(
    () => readListParams(params, staff),
    [params, staff],
  )
  const narrowed = Boolean(query || organizations.length || countries.length || periods.length || updatedWithin)

  /** Null or an empty list removes a parameter. Any change to what is listed goes back to page 1. */
  const update = (changes: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries({ page: null, ...changes })) {
      next.delete(key)
      for (const v of [value ?? []].flat()) if (v) next.append(key, v)
    }
    setParams(next, { replace: true })
  }

  const clearFilters = () => update({ q: null, org: null, country: null, quarter: null, updated: null })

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
    () => filterReports(reports ?? [], { query, organizations, countries, periods, updatedWithin }, codeOf),
    [reports, query, organizations, countries, periods, updatedWithin],
  )
  const sorted = useMemo(
    () => sortReports(scoped.filter((r) => tab.match(r.status)), sort, language),
    [scoped, tab, sort, language],
  )
  const page = paginate(sorted, requestedPage)

  const countryOptions = useMemo(
    () => [...new Set(orgs?.map((o) => o.country).filter((c) => c !== null))].sort(compareText(language)),
    [orgs, language],
  )
  const inCountries = (chosen: string[]) => orgs?.filter((o) => !chosen.length || (o.country !== null && chosen.includes(o.country))) ?? []
  const quarterOptions = useMemo(() => periodOptions(reports ?? []), [reports])

  const chooseCountries = (chosen: string[]) => {
    // Partners outside the chosen countries match nothing, and are no longer in the partner list to untick.
    const partners = inCountries(chosen)
    update({ country: chosen, org: chosen.length ? organizations.filter((id) => partners.some((o) => o.id === id)) : organizations })
  }

  const columnCount = staff ? 6 : 4
  const head = (key: SortKey, className?: string) => (
    <SortableHead label={t(`reports.column.${key}`)} sort={sort} sortKey={key} onSort={toggleSort} className={className} />
  )

  return (
    <>
      <PageHeader
        title={t('reports.title')}
        description={
          staff
            ? undefined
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
              <FilterMultiSelect
                label={t('reports.filterByPartner')}
                anyLabel={t('reports.allPartners')}
                countLabel={(count) => t('reports.partnerCount', { count })}
                values={organizations}
                options={inCountries(countries).map((o) => ({ value: o.id, label: o.name }))}
                onChange={(v) => update({ org: v })}
              />
              <FilterMultiSelect
                label={t('reports.filterByCountry')}
                anyLabel={t('reports.allCountries')}
                countLabel={(count) => t('reports.countryCount', { count })}
                values={countries}
                options={countryOptions.map((c) => ({ value: c, label: c }))}
                onChange={chooseCountries}
              />
            </>
          )}
          <FilterMultiSelect
            label={t('reports.filterByQuarter')}
            anyLabel={t('reports.anyQuarter')}
            countLabel={(count) => t('reports.quarterCount', { count })}
            values={periods}
            options={quarterOptions}
            onChange={(v) => update({ quarter: v })}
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
                  <TableHead className="min-w-64 text-muted-foreground">{t('reports.column.report')}</TableHead>
                  {staff && head('partner')}
                  {staff && head('country')}
                  {head('quarter')}
                  {head('status')}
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

// Radix Select has no empty value, so "any" stands in for it.
const ANY = '__any'

interface FilterOption {
  value: string
  label: string
}

const FILTER_IN_USE = 'border-primary/40 bg-accent text-accent-foreground'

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
  options: FilterOption[]
  onChange: (value: string | null) => void
}) {
  return (
    <Select value={value ?? ANY} onValueChange={(v) => onChange(v === ANY ? null : v)}>
      <SelectTrigger aria-label={label} className={cn('max-w-56', value && FILTER_IN_USE)}>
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

interface MultiSelectProps {
  anyLabel: string
  /** The options ticked. None means any. */
  values: string[]
  options: FilterOption[]
  onChange: (values: string[]) => void
}

/** A filter that takes several values. The menu stays open while they are ticked. */
function FilterMultiSelect({ label, countLabel, ...menu }: MultiSelectProps & { label: string; countLabel: (count: number) => string }) {
  const { anyLabel, values, options } = menu
  // As in FilterSelect, the filter's name stands in for a value that isn't in the list.
  const summary =
    values.length === 0 ? anyLabel : values.length === 1 ? (options.find((o) => o.value === values[0])?.label ?? label) : countLabel(values.length)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          aria-label={`${label}: ${summary}`}
          className={cn('max-w-56 border-input bg-transparent pr-2 font-normal', values.length > 0 && FILTER_IN_USE)}
        >
          <span className="truncate">{summary}</span>
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-auto max-w-80 min-w-(--radix-dropdown-menu-trigger-width)">
        <MultiSelectItems {...menu} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Mounted each time the menu opens. */
function MultiSelectItems({ anyLabel, values, options, onChange }: MultiSelectProps) {
  // What was ticked on opening comes first, so it can be found in a long list. Fixed until the next opening, so rows don't move under the pointer.
  const [first] = useState(values)
  const top = options.filter((o) => first.includes(o.value))
  const rest = options.filter((o) => !first.includes(o.value))
  const keepOpen = (e: Event) => e.preventDefault()
  const item = (o: FilterOption) => (
    <DropdownMenuCheckboxItem
      key={o.value}
      checked={values.includes(o.value)}
      onCheckedChange={(on) => onChange(on ? [...values, o.value] : values.filter((v) => v !== o.value))}
      onSelect={keepOpen}
    >
      {o.label}
    </DropdownMenuCheckboxItem>
  )
  return (
    <>
      <DropdownMenuCheckboxItem checked={values.length === 0} onCheckedChange={() => onChange([])} onSelect={keepOpen}>
        {anyLabel}
      </DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      {top.map(item)}
      {top.length > 0 && rest.length > 0 && <DropdownMenuSeparator />}
      {rest.map(item)}
    </>
  )
}

function ReportRow({ report: r, staff, listSearch, onOpen }: { report: ReportListItem; staff: boolean; listSearch: string; onOpen: () => void }) {
  const { t } = useTranslation()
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
        <>
          <TableCell>{r.organization?.name}</TableCell>
          <TableCell>{r.organization?.country}</TableCell>
        </>
      )}
      <TableCell className="tabular whitespace-nowrap">{r.reporting_period}</TableCell>
      <TableCell>
        <StatusBadge status={r.status} />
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

