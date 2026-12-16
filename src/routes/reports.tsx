import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'

import { useAuth, isStaffRole } from '@/lib/auth'
import { serverErrorMessage } from '@/lib/server-errors'
import { useOrganizations, useReports, type ReportListItem } from '@/lib/queries'
import { reportCode, type ReportStatus } from '@/lib/status'
import { timeAgo, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/app-shell'
import { StatusBadge } from '@/components/status-badge'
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

export default function ReportsPage() {
  const { t } = useTranslation()
  const { profile } = useAuth()
  const staff = isStaffRole(profile?.role)
  const filters = staff ? STAFF_FILTERS : PARTNER_FILTERS
  const [params, setParams] = useSearchParams()
  const active = (params.get('filter') as FilterKey) ?? filters[0]!.key
  const orgFilter = params.get('org') ?? 'all'
  const [query, setQuery] = useState('')
  const { data: reports, isLoading, error } = useReports()
  const { data: orgs } = useOrganizations()
  const navigate = useNavigate()

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const scoped = useMemo(
    () => (reports ?? []).filter((r) => orgFilter === 'all' || r.organization_id === orgFilter),
    [reports, orgFilter],
  )

  const visible = useMemo(() => {
    const def = filters.find((f) => f.key === active) ?? filters[0]!
    const q = query.trim().toLowerCase()
    return scoped.filter(
      (r) =>
        def.match(r.status) &&
        (!q ||
          r.title.toLowerCase().includes(q) ||
          r.reporting_period.toLowerCase().includes(q) ||
          r.organization?.name.toLowerCase().includes(q) ||
          reportCode(r.organization?.name, r.reporting_period, r.id).toLowerCase().includes(q)),
    )
  }, [scoped, filters, active, query])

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
          {filters.map((f) => {
            const count = scoped.filter((r) => f.match(r.status)).length
            const selected = f.key === active
            return (
              <button
                key={f.key}
                role="tab"
                aria-selected={selected}
                onClick={() => setParam('filter', f.key === filters[0]!.key ? null : f.key)}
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
              onChange={(e) => setQuery(e.target.value)}
              placeholder={staff ? t('reports.searchStaff') : t('reports.searchPartner')}
              aria-label={t('reports.searchLabel')}
              className="pl-8"
            />
          </div>
          {staff && (
            <Select value={orgFilter} onValueChange={(v) => setParam('org', v === 'all' ? null : v)}>
              <SelectTrigger className="w-56" aria-label={t('reports.filterByPartner')}>
                <SelectValue placeholder={t('reports.allPartners')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('reports.allPartners')}</SelectItem>
                {orgs?.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {error ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            {t('reports.loadFailed', { message: serverErrorMessage(error.message) })}
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="min-w-64">{t('reports.column.report')}</TableHead>
                  {staff && <TableHead>{t('reports.column.partner')}</TableHead>}
                  <TableHead>{t('reports.column.period')}</TableHead>
                  <TableHead>{t('reports.column.status')}</TableHead>
                  <TableHead>{t('reports.column.files')}</TableHead>
                  <TableHead className="text-right">{t('reports.column.updated')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading &&
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={staff ? 6 : 5}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {!isLoading &&
                  visible.map((r) => (
                    <ReportRow key={r.id} report={r} staff={staff} onOpen={() => navigate(`/reports/${r.id}`)} />
                  ))}
                {!isLoading && visible.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={staff ? 6 : 5} className="py-12 text-center">
                      <EmptyState staff={staff} filtered={(reports?.length ?? 0) > 0} />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </>
  )
}

function ReportRow({ report: r, staff, onOpen }: { report: ReportListItem; staff: boolean; onOpen: () => void }) {
  const { t } = useTranslation()
  const hasNarrative = r.documents.some((d) => d.kind === 'narrative')
  const hasFinancial = r.documents.some((d) => d.kind === 'financial')
  const needsPartner = !staff && (r.status === 'submitting' || r.status === 'changes_requested')
  return (
    <TableRow className="cursor-pointer" onClick={onOpen}>
      <TableCell>
        <Link
          to={`/reports/${r.id}`}
          className="font-medium text-foreground hover:text-primary focus-visible:underline focus-visible:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          {r.title}
        </Link>
        <div className="tabular mt-0.5 font-mono text-xs text-muted-foreground">
          {reportCode(r.organization?.name, r.reporting_period, r.id)}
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
        {hasNarrative && hasFinancial ? (
          <span className="text-muted-foreground">{t('reports.files.both')}</span>
        ) : (
          <span style={{ color: 'var(--status-changes-fg)' }} className="font-medium">
            {t(!hasNarrative && !hasFinancial ? 'reports.files.none' : !hasNarrative ? 'reports.files.narrativeMissing' : 'reports.files.financialMissing')}
          </span>
        )}
      </TableCell>
      <TableCell className="text-right whitespace-nowrap text-muted-foreground" title={formatDate(r.updated_at)}>
        {timeAgo(r.updated_at)}
      </TableCell>
    </TableRow>
  )
}

function EmptyState({ staff, filtered }: { staff: boolean; filtered: boolean }) {
  const { t } = useTranslation()
  if (filtered) return <p className="text-sm text-muted-foreground">{t('reports.empty.filtered')}</p>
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

