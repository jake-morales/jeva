import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { useRecentEvents, useReports, useTurnaround, type ReportListItem } from '@/lib/queries'
import { STATUS_FILL, STATUS_TOKEN, reportCode, type ReportStatus } from '@/lib/status'
import { serverErrorMessage } from '@/lib/server-errors'
import { useNow } from '@/lib/use-now'
import { formatDuration, timeAgo } from '@/lib/format'
import { PageHeader } from '@/components/app-shell'
import { StatusBadge, STATUS_ICON } from '@/components/status-badge'
import { StatusEventText } from '@/components/status-event-text'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** Chart order is the validated palette order (see index.css), drafts last as neutral. */
const CHART_ORDER: ReportStatus[] = ['submitted', 'under_review', 'approved', 'changes_requested', 'rejected', 'submitting']
const CHART_VAR = STATUS_FILL

const DAY = 86_400_000

function countBy(reports: ReportListItem[]) {
  const c = Object.fromEntries(CHART_ORDER.map((s) => [s, 0])) as Record<ReportStatus, number>
  for (const r of reports) c[r.status]++
  return c
}

function median(xs: number[]) {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export default function DashboardPage() {
  const { t } = useTranslation()
  const { data: reports, isLoading, error, refetch } = useReports()
  const { data: turnaround } = useTurnaround()
  const all = useMemo(() => reports ?? [], [reports])
  const counts = useMemo(() => countBy(all), [all])
  const waiting = all.filter((r) => r.status === 'submitted' || r.status === 'under_review')
  const medianHours = median((turnaround ?? []).map((t) => Number(t.hours_to_decision)).filter((n) => Number.isFinite(n)))

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        description={
          <span className="inline-flex items-center gap-2">
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:hidden" style={{ backgroundColor: 'var(--status-approved-fg)' }} />
              <span className="relative inline-flex size-2 rounded-full" style={{ backgroundColor: 'var(--status-approved-fg)' }} />
            </span>
            {t('dashboard.description')}
          </span>
        }
      />

      {error ? (
        <div className="px-5 py-6 md:px-8">
          <LoadError message={serverErrorMessage(error.message)} onRetry={() => refetch()} />
        </div>
      ) : (
      <div className="space-y-10 px-5 py-6 md:px-8">
        {/* Summary sentence instead of KPI tiles */}
        <section aria-labelledby="pipeline-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 id="pipeline-heading" className="text-base font-semibold">
              {t('dashboard.byStatus')}
            </h2>
            {isLoading ? (
              <Skeleton className="h-4 w-72" />
            ) : (
              <p className="text-sm text-muted-foreground">
                <Trans t={t} i18nKey="dashboard.waiting" count={waiting.length} components={{ b: <span className="tabular font-semibold text-foreground" /> }} />
                {' · '}
                <Trans t={t} i18nKey="dashboard.total" count={all.length} components={{ b: <span className="tabular font-semibold text-foreground" /> }} />
                {medianHours !== null && (
                  <>
                    {' · '}
                    <Trans
                      t={t}
                      i18nKey="dashboard.median"
                      values={{ duration: formatDuration(medianHours * 3_600_000) }}
                      components={{ b: <span className="tabular font-semibold text-foreground" /> }}
                    />
                  </>
                )}
              </p>
            )}
          </div>
          {isLoading ? <Skeleton className="mt-4 h-10 w-full" /> : <PipelineBar counts={counts} total={all.length} />}
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-10">
            <NeedsAttention reports={waiting} loading={isLoading} />
            <ByPartner reports={all} turnaround={turnaround ?? []} loading={isLoading} />
          </div>
          <RecentActivity />
        </div>
      </div>
      )}
    </>
  )
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm" role="alert">
      <p className="font-medium text-destructive">{t('dashboard.loadFailed')}</p>
      <p className="mt-1 text-muted-foreground">{message}</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
        {t('dashboard.tryAgain')}
      </Button>
    </div>
  )
}

// ---------------------------------------------------------------------------

function PipelineBar({ counts, total }: { counts: Record<ReportStatus, number>; total: number }) {
  const { t } = useTranslation()
  if (total === 0) return <p className="mt-4 text-sm text-muted-foreground">{t('dashboard.noReports')}</p>
  return (
    <div className="mt-4">
      <div className="flex h-10 w-full gap-0.5" role="img" aria-label={CHART_ORDER.map((s) => `${t(`status.${s}.label`)} ${counts[s]}`).join(', ')}>
        {CHART_ORDER.filter((s) => counts[s] > 0).map((s, i, arr) => (
          <Tooltip key={s}>
            <TooltipTrigger asChild>
              <Link
                to={`/reports?filter=${s}`}
                className="h-full min-w-1.5 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                style={{
                  flexGrow: counts[s],
                  flexBasis: 0,
                  backgroundColor: CHART_VAR[s],
                  borderTopLeftRadius: i === 0 ? 4 : 0,
                  borderBottomLeftRadius: i === 0 ? 4 : 0,
                  borderTopRightRadius: i === arr.length - 1 ? 4 : 0,
                  borderBottomRightRadius: i === arr.length - 1 ? 4 : 0,
                }}
                aria-label={`${t(`status.${s}.label`)}: ${counts[s]}`}
              />
            </TooltipTrigger>
            <TooltipContent>
              <span className="tabular font-medium">{counts[s]}</span> {t(`status.${s}.label`).toLocaleLowerCase()} · {Math.round((counts[s] / total) * 100)}%
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {CHART_ORDER.map((s) => {
          const Icon = STATUS_ICON[s]
          return (
            <li key={s}>
              <Link to={`/reports?filter=${s}`} className="group inline-flex items-center gap-2 text-sm">
                <span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: CHART_VAR[s] }} />
                <Icon className="size-3.5 text-muted-foreground" aria-hidden />
                <span className="text-muted-foreground group-hover:text-foreground">{t(`status.${s}.label`)}</span>
                <span className="tabular font-semibold">{counts[s]}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function NeedsAttention({ reports, loading }: { reports: ReportListItem[]; loading: boolean }) {
  const { t } = useTranslation()
  // Oldest submission first: that's who has waited longest.
  const sorted = [...reports].sort((a, b) => new Date(a.submitted_at ?? a.updated_at).getTime() - new Date(b.submitted_at ?? b.updated_at).getTime())
  const now = useNow()
  return (
    <section aria-labelledby="queue-heading">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="queue-heading" className="text-base font-semibold">
          {t('dashboard.queue.title')}
        </h2>
        <Link to="/reports" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          {t('report.all')} <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('dashboard.queue.description')}</p>
      <div className="mt-4 overflow-hidden rounded-lg border border-border">
        {loading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
          </div>
        ) : sorted.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">{t('dashboard.queue.empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {sorted.map((r) => {
              const waitedMs = Math.max(0, now - new Date(r.submitted_at ?? r.updated_at).getTime())
              const waitedDays = Math.floor(waitedMs / DAY)
              const waitedHours = Math.floor(waitedMs / 3_600_000)
              return (
                <li key={r.id}>
                  <Link to={`/reports/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                    <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                      <p className="truncate text-sm font-medium">{r.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {r.organization?.name} · {r.reporting_period}
                        {r.reviewer && ` · ${r.reviewer.full_name}`}
                      </p>
                    </div>
                    <StatusBadge status={r.status} />
                    <span
                      className="tabular ml-auto text-right text-sm sm:w-32"
                      style={waitedDays >= 7 ? { color: 'var(--status-changes-fg)', fontWeight: 500 } : undefined}
                    >
                      {waitedDays >= 1
                        ? t('dashboard.queue.waiting', { duration: t('time.days', { count: waitedDays }) })
                        : waitedHours >= 1
                          ? t('dashboard.queue.waiting', { duration: t('time.hours', { count: waitedHours }) })
                          : t('dashboard.queue.justArrived')}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}

function ByPartner({
  reports,
  turnaround,
  loading,
}: {
  reports: ReportListItem[]
  turnaround: { organization_id: string | null; hours_to_decision: number | null }[]
  loading: boolean
}) {
  const { t } = useTranslation()
  const rows = useMemo(() => {
    const byOrg = new Map<string, { name: string; country: string; reports: ReportListItem[] }>()
    for (const r of reports) {
      if (!r.organization) continue
      const e = byOrg.get(r.organization.id) ?? { name: r.organization.name, country: r.organization.country ?? '', reports: [] }
      e.reports.push(r)
      byOrg.set(r.organization.id, e)
    }
    return [...byOrg.entries()]
      .map(([id, e]) => ({
        id,
        ...e,
        counts: countBy(e.reports),
        median: median(turnaround.filter((t) => t.organization_id === id).map((t) => Number(t.hours_to_decision))),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [reports, turnaround])
  const max = Math.max(1, ...rows.map((r) => r.reports.length))

  return (
    <section aria-labelledby="partners-heading">
      <h2 id="partners-heading" className="text-base font-semibold">
        {t('dashboard.partners.title')}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('dashboard.partners.description')}</p>
      <div className="mt-4 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-muted-foreground">
            <tr>
              <th className="min-w-52 px-4 py-2.5 font-medium">{t('dashboard.partners.partner')}</th>
              <th className="w-1/2 px-4 py-2.5 font-medium">{t('dashboard.partners.reports')}</th>
              <th className="px-4 py-2.5 text-right font-medium whitespace-nowrap">{t('dashboard.partners.waiting')}</th>
              <th className="px-4 py-2.5 text-right font-medium whitespace-nowrap">{t('dashboard.partners.median')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && (
              <tr>
                <td colSpan={4} className="p-4">
                  <Skeleton className="h-5 w-full" />
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="p-6 text-center text-muted-foreground">
                  {t('dashboard.partners.empty')}
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3">
                  <Link to={`/reports?org=${row.id}&filter=all`} className="font-medium hover:text-primary">
                    {row.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">{row.country}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-3 flex-1 gap-0.5" style={{ maxWidth: `${(row.reports.length / max) * 100}%` }}>
                      {CHART_ORDER.filter((s) => row.counts[s] > 0).map((s, i, arr) => (
                        <Tooltip key={s}>
                          <TooltipTrigger asChild>
                            <span
                              tabIndex={0}
                              className="h-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              style={{
                                flexGrow: row.counts[s],
                                flexBasis: 0,
                                backgroundColor: CHART_VAR[s],
                                borderTopLeftRadius: i === 0 ? 3 : 0,
                                borderBottomLeftRadius: i === 0 ? 3 : 0,
                                borderTopRightRadius: i === arr.length - 1 ? 3 : 0,
                                borderBottomRightRadius: i === arr.length - 1 ? 3 : 0,
                              }}
                              aria-label={`${t(`status.${s}.label`)}: ${row.counts[s]}`}
                            />
                          </TooltipTrigger>
                          <TooltipContent>
                            {row.name}: <span className="tabular font-medium">{row.counts[s]}</span> {t(`status.${s}.label`).toLocaleLowerCase()}
                          </TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                    <span className="tabular w-6 shrink-0 text-right font-semibold">{row.reports.length}</span>
                  </div>
                </td>
                <td className="tabular px-4 py-3 text-right">{row.counts.submitted + row.counts.under_review}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap text-muted-foreground">
                  {row.median === null ? '—' : formatDuration(row.median * 3_600_000)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function RecentActivity() {
  const { t } = useTranslation()
  const { data: events, isLoading, error } = useRecentEvents(14)
  return (
    <section aria-labelledby="activity-heading" className="min-w-0 xl:sticky xl:top-6 xl:self-start">
      <h2 id="activity-heading" className="text-base font-semibold">
        {t('dashboard.activity.title')}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('dashboard.activity.description')}</p>
      <ol className="mt-4 divide-y divide-border rounded-lg border border-border" aria-live="polite">
        {isLoading &&
          Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="p-3">
              <Skeleton className="h-9 w-full" />
            </li>
          ))}
        {events?.map((e) => {
          const s = e.to_status as ReportStatus
          const Icon = STATUS_ICON[s]
          return (
            <li key={e.id}>
              <Link to={`/reports/${e.report_id}`} className="flex gap-3 px-3.5 py-3 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                <Icon className="mt-0.5 size-4 shrink-0" style={{ color: `var(--status-${STATUS_TOKEN[s]}-fg)` }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <StatusEventText actor={e.actor?.full_name} from={e.from_status as ReportStatus | null} to={s} />
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {e.report ? `${e.report.title} · ${reportCode(e.report.organization?.name, e.report.reporting_period, e.report.id)}` : ''}
                  </p>
                </div>
                <time className="shrink-0 text-xs text-muted-foreground" dateTime={e.created_at}>
                  {timeAgo(e.created_at)}
                </time>
              </Link>
            </li>
          )
        })}
        {error && (
          <li className="p-4 text-sm text-destructive" role="alert">
            {t('dashboard.activity.loadFailed', { message: serverErrorMessage(error.message) })}
          </li>
        )}
        {events?.length === 0 && <li className="p-4 text-sm text-muted-foreground">{t('dashboard.activity.empty')}</li>}
      </ol>
    </section>
  )
}
