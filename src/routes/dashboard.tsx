import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import type { DayCount, FollowUpReason, Ranked, ReportPart } from '@/lib/dashboard'
import { formatDateTime, formatDuration } from '@/lib/format'
import { useDashboard } from '@/lib/queries'
import { serverErrorMessage } from '@/lib/server-errors'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

type Summary = NonNullable<ReturnType<typeof useDashboard>['data']>

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

/** Plum picks out the bar to look at; the rest step back. No status colours: these bars aren't statuses. */
const barColor = (highlighted: boolean) => (highlighted ? 'var(--primary)' : 'var(--chart-5)')

export default function DashboardPage() {
  const { t } = useTranslation()
  const { data, error, dataUpdatedAt, refetch } = useDashboard()

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        description={data ? t('dashboard.asOf', { time: formatDateTime(new Date(dataUpdatedAt).toISOString()) }) : !error && t('common.loading')}
      />
      <div className="space-y-10 px-5 py-6 md:px-8">
        {error ? (
          <LoadError message={serverErrorMessage(error.message)} onRetry={() => refetch()} />
        ) : (
          <>
            <Compliance data={data?.compliance} />
            <Efficiency data={data?.efficiency} />
            <Quality data={data?.quality} />
          </>
        )}
      </div>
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
// The three sections
// ---------------------------------------------------------------------------

function Compliance({ data }: { data?: Summary['compliance'] }) {
  const { t } = useTranslation()
  const late = data?.notSubmitted ?? 0
  const partLabel = (part: ReportPart) =>
    part === 'narrative' || part === 'financial' ? t(`dashboard.compliance.part.${part}`) : t(`form.section.${part}.label`)
  return (
    <Section
      id="compliance"
      loading={!data}
      figure={
        <Trans
          t={t}
          i18nKey="dashboard.compliance.figure"
          values={{ late, total: data?.partners }}
          components={{ rest: <span className="text-muted-foreground" /> }}
        />
      }
    >
      {late === 0 ? (
        <Empty>{t('dashboard.compliance.empty')}</Empty>
      ) : (
        <RankedBars
          items={data!.missing}
          label={partLabel}
          tooltip={(count) => t('dashboard.compliance.share', { count, total: late, share: percent(count, late) })}
        />
      )}
    </Section>
  )
}

function Efficiency({ data }: { data?: Summary['efficiency'] }) {
  const { t } = useTranslation()
  return (
    <Section id="efficiency" loading={!data} figure={data?.medianWait == null ? '—' : formatDuration(data.medianWait)}>
      {data?.medianDuration == null ? (
        <Empty>{t('dashboard.efficiency.empty')}</Empty>
      ) : (
        <>
          <Histogram byDay={data.byDay} total={data.decided} />
          <p className="mt-4 text-sm text-muted-foreground">
            {t('dashboard.efficiency.median', { count: data.decided, duration: formatDuration(data.medianDuration) })}
          </p>
        </>
      )}
    </Section>
  )
}

function Quality({ data }: { data?: Summary['quality'] }) {
  const { t } = useTranslation()
  const { reviewed = 0, followedUp = 0, withoutReason = 0 } = data ?? {}
  return (
    <Section
      id="quality"
      loading={!data}
      figure={reviewed === 0 ? '—' : percent(followedUp, reviewed)}
      aside={
        reviewed > 0 && (
          <p className="tabular mt-1 text-sm text-muted-foreground">{t('dashboard.quality.detail', { followedUp, reviewed })}</p>
        )
      }
    >
      {followedUp === 0 ? (
        <Empty>{t('dashboard.quality.empty')}</Empty>
      ) : (
        <>
          <RankedBars
            items={data!.reasons}
            label={(reason: FollowUpReason) => t(`dashboard.quality.reason.${reason}`)}
            tooltip={(count) => t('dashboard.quality.share', { count, total: followedUp, share: percent(count, followedUp) })}
          />
          {withoutReason > 0 && (
            <p className="mt-4 text-xs text-muted-foreground">{t('dashboard.quality.withoutReason', { count: withoutReason })}</p>
          )}
        </>
      )}
    </Section>
  )
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** One question: the headline number on the left, the chart that explains it on the right. */
function Section({
  id,
  loading,
  figure,
  aside,
  children,
}: {
  id: 'compliance' | 'efficiency' | 'quality'
  loading: boolean
  figure: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby={`${id}-heading`} aria-busy={loading}>
      <h2 id={`${id}-heading`} className="text-base font-semibold">
        {t(`dashboard.${id}.title`)}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t(`dashboard.${id}.subtitle`)}</p>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] rounded-lg border border-border lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="border-b border-border p-5 lg:border-r lg:border-b-0">
          {loading ? (
            <Skeleton className="h-10 w-32" />
          ) : (
            <p className="tabular text-4xl font-semibold tracking-tight">{figure}</p>
          )}
          <p className="mt-1 text-sm font-medium">{t(`dashboard.${id}.figureLabel`)}</p>
          {!loading && aside}
        </div>
        <div className="p-5">
          <h3 className="text-sm font-semibold">{t(`dashboard.${id}.chartTitle`)}</h3>
          <div className="mt-5">{loading ? <Skeleton className="h-40 w-full" /> : children}</div>
        </div>
      </div>
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>
}

/** Bars share one scale. `items` arrive sorted, so the first is the biggest. */
function RankedBars<K extends string>({
  items,
  label,
  tooltip,
}: {
  items: Ranked<K>[]
  label: (key: K) => string
  tooltip: (count: number) => string
}) {
  const max = Math.max(1, items[0]?.count ?? 0)
  return (
    <ol className="space-y-3">
      {items.map(({ key, count }) => {
        const top = count === max
        return (
          <li key={key} className="grid items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[14rem_minmax(0,1fr)]">
            <span className={top ? 'font-medium' : 'text-muted-foreground'}>{label(key)}</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  tabIndex={0}
                  className="group flex h-6 items-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span
                    aria-hidden
                    className="h-5 rounded-r-sm transition-opacity group-hover:opacity-85"
                    style={{ width: `calc((100% - 2.75rem) * ${count / max})`, backgroundColor: barColor(top) }}
                  />
                  <span className={`tabular ${top ? 'font-semibold' : ''}`}>{count}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>{tooltip(count)}</TooltipContent>
            </Tooltip>
          </li>
        )
      })}
    </ol>
  )
}

/** How many reviews took how many days: one bar per day, up to the longest. The median day is picked out. */
function Histogram({ byDay, total }: { byDay: DayCount[]; total: number }) {
  const { t } = useTranslation()
  const max = Math.max(1, ...byDay.map((d) => d.count))
  return (
    <div>
      {/* Bars keep a readable width, so long tails and narrow screens scroll. The padding leaves room for focus outlines. */}
      <ol className="-mx-1 flex gap-0.5 overflow-x-auto p-1">
        {byDay.map(({ days, count, isMedian }) => (
          <li key={days} className="min-w-6 flex-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  tabIndex={0}
                  className="group rounded-sm text-center text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="flex h-40 flex-col justify-end border-b border-border">
                    <span className={`tabular mb-1 ${isMedian ? 'font-semibold' : ''}`}>{count}</span>
                    <span
                      aria-hidden
                      className="w-full shrink-0 rounded-t-sm transition-opacity group-hover:opacity-85"
                      style={{ height: `calc((100% - 1.75rem) * ${count / max})`, backgroundColor: barColor(isMedian) }}
                    />
                  </div>
                  <span className="tabular mt-1.5 block text-muted-foreground">{days}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>{t('dashboard.efficiency.share', { count, total, duration: t('time.days', { count: days }) })}</TooltipContent>
            </Tooltip>
          </li>
        ))}
      </ol>
      <p className="mt-1 text-center text-xs text-muted-foreground">{t('dashboard.efficiency.axis')}</p>
    </div>
  )
}
