import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'

import { useAuth, isStaffRole } from '@/lib/auth'
import { useOrganizations, useReports, type ReportListItem } from '@/lib/queries'
import { reportCode, type ReportStatus } from "@/lib/status"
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
  label: string
  match: (s: ReportStatus) => boolean
}

const STAFF_FILTERS: FilterDef[] = [
  { key: 'needs_review', label: 'Needs review', match: (s) => s === 'submitted' || s === 'under_review' },
  { key: 'all', label: 'All', match: () => true },
  { key: 'submitted', label: 'Submitted', match: (s) => s === 'submitted' },
  { key: 'under_review', label: 'Under review', match: (s) => s === 'under_review' },
  { key: 'changes_requested', label: 'Changes requested', match: (s) => s === 'changes_requested' },
  { key: 'approved', label: 'Approved', match: (s) => s === 'approved' },
  { key: 'rejected', label: 'Rejected', match: (s) => s === 'rejected' },
  { key: 'submitting', label: 'Drafts', match: (s) => s === 'submitting' },
]

const PARTNER_FILTERS: FilterDef[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'needs_you', label: 'Needs you', match: (s) => s === 'submitting' || s === 'changes_requested' },
  { key: 'submitted', label: 'With the foundation', match: (s) => s === 'submitted' || s === 'under_review' },
  { key: 'approved', label: 'Approved', match: (s) => s === 'approved' },
  { key: 'rejected', label: 'Rejected', match: (s) => s === 'rejected' },
]

export default function ReportsPage() {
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
        title="Reports"
        description={
          staff
            ? 'Every partner report, newest activity first. Updates arrive live.'
            : `Reports from ${profile?.organization?.name ?? 'your organization'}. Updates arrive live.`
        }
        actions={
          !staff && (
            <Button asChild>
              <Link to="/reports/new">
                <Plus className="size-4" aria-hidden /> New report
              </Link>
            </Button>
          )
        }
      >
        <div className="-mb-5 mt-5 flex gap-5 overflow-x-auto" role="tablist" aria-label="Filter reports by status">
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
                {f.label}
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
              placeholder={staff ? 'Search title, partner, period or code' : 'Search title, period or code'}
              aria-label="Search reports"
              className="pl-8"
            />
          </div>
          {staff && (
            <Select value={orgFilter} onValueChange={(v) => setParam('org', v === 'all' ? null : v)}>
              <SelectTrigger className="w-56" aria-label="Filter by partner">
                <SelectValue placeholder="All partners" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All partners</SelectItem>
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
            Couldn’t load reports: {error.message}
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="min-w-64">Report</TableHead>
                  {staff && <TableHead>Partner</TableHead>}
                  <TableHead>Period</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Files</TableHead>
                  <TableHead className="text-right">Updated</TableHead>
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
              · Needs you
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
          <span className="text-muted-foreground">Both attached</span>
        ) : (
          <span style={{ color: 'var(--status-changes-fg)' }} className="font-medium">
            {!hasNarrative && !hasFinancial ? 'None yet' : !hasNarrative ? 'Narrative missing' : 'Financial missing'}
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
  if (filtered) return <p className="text-sm text-muted-foreground">No reports match this filter.</p>
  return staff ? (
    <p className="text-sm text-muted-foreground">No partner reports yet. They’ll appear here the moment a partner starts one.</p>
  ) : (
    <div>
      <p className="text-sm font-medium">No reports yet</p>
      <p className="mt-1 text-sm text-muted-foreground">Start your first report for this period. You can attach files next.</p>
      <Button asChild className="mt-4" size="sm">
        <Link to="/reports/new">
          <Plus className="size-4" aria-hidden /> New report
        </Link>
      </Button>
    </div>
  )
}

