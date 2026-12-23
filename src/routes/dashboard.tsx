import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Trans, useTranslation } from 'react-i18next'

import type { DurationBin, FollowUpReason, Ranked, ReportPart } from '@/lib/dashboard'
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
            <Reviews data={data?.reviews} />
            <FollowUps data={data?.followUps} />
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
  const late = data?.notSubmitted ?? []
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
          values={{ late: late.length, total: data?.partners }}
          components={{ rest: <span className="text-muted-foreground" /> }}
        />
      }
      aside={
        late.length > 0 && (
          <PartnerList partners={late} />
        )
      }
    >
      {late.length === 0 ? (
        <Empty>{t('dashboard.compliance.empty')}</Empty>
      ) : (
        <RankedBars
          items={data!.missing}
          label={partLabel}
          tooltip={(count) => t('dashboard.compliance.share', { count, total: late.length, share: percent(count, late.length) })}
        />
      )}
    </Section>
  )
}

const PARTNERS_SHOWN = 6

function PartnerList({ partners }: { partners: { id: string; name: string }[] }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  return (
    <>
      <ul className="mt-4 space-y-1 text-sm">
        {(expanded ? partners : partners.slice(0, PARTNERS_SHOWN)).map((partner) => (
          <li key={partner.id}>
            <Link to={`/reports?org=${partner.id}&filter=all`} className="text-primary hover:underline">
              {partner.name}
            </Link>
          </li>
        ))}
      </ul>
      {partners.length > PARTNERS_SHOWN && (
        <Button variant="outline" size="sm" className="mt-3" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t('dashboard.compliance.showFewer') : t('dashboard.compliance.showAll', { count: partners.length })}
        </Button>
      )}
    </>
  )
}

function Reviews({ data }: { data?: Summary['reviews'] }) {
  const { t } = useTranslation()
  return (
    <Section id="reviews" loading={!data} figure={data?.medianWait == null ? '—' : formatDuration(data.medianWait)}>
      {data?.medianDuration == null ? (
        <Empty>{t('dashboard.reviews.empty')}</Empty>
      ) : (
        <>
          <Histogram bins={data.bins} total={data.decided} />
          <p className="mt-4 text-sm text-muted-foreground">
            {t('dashboard.reviews.median', { count: data.decided, duration: formatDuration(data.medianDuration) })}
          </p>
        </>
      )}
    </Section>
  )
}

function FollowUps({ data }: { data?: Summary['followUps'] }) {
  const { t } = useTranslation()
  const { reviewed = 0, followedUp = 0, withoutReason = 0 } = data ?? {}
  return (
    <Section
      id="followUps"
      loading={!data}
      figure={reviewed === 0 ? '—' : percent(followedUp, reviewed)}
      aside={
        reviewed > 0 && (
          <p className="tabular mt-1 text-sm text-muted-foreground">{t('dashboard.followUps.detail', { followedUp, reviewed })}</p>
        )
      }
    >
      {followedUp === 0 ? (
        <Empty>{t('dashboard.followUps.empty')}</Empty>
      ) : (
        <>
          <RankedBars
            items={data!.reasons}
            label={(reason: FollowUpReason) => t(`dashboard.followUps.reason.${reason}`)}
            tooltip={(count) => t('dashboard.followUps.share', { count, total: followedUp, share: percent(count, followedUp) })}
          />
          {withoutReason > 0 && (
            <p className="mt-4 text-xs text-muted-foreground">{t('dashboard.followUps.withoutReason', { count: withoutReason })}</p>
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
  id: 'compliance' | 'reviews' | 'followUps'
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
          <p className="mt-0.5 text-sm text-muted-foreground">{t(`dashboard.${id}.chartDescription`)}</p>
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

/** How many reviews took how many days. The bin holding the median is picked out. */
function Histogram({ bins, total }: { bins: DurationBin[]; total: number }) {
  const { t } = useTranslation()
  const max = Math.max(1, ...bins.map((b) => b.count))
  return (
    <div className="max-w-2xl">
      <ol className="flex gap-0.5">
        {bins.map((bin) => {
          const days = bin.to === null ? `${bin.from}+` : `${bin.from}–${bin.to}`
          return (
            <li key={bin.from} className="min-w-0 flex-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div
                    tabIndex={0}
                    className="group rounded-sm text-center text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <div className="flex h-40 flex-col justify-end border-b border-border">
                      <span className={`tabular mb-1 ${bin.hasMedian ? 'font-semibold' : ''}`}>{bin.count}</span>
                      <span
                        aria-hidden
                        className="w-full shrink-0 rounded-t-sm transition-opacity group-hover:opacity-85"
                        style={{ height: `calc((100% - 1.75rem) * ${bin.count / max})`, backgroundColor: barColor(bin.hasMedian) }}
                      />
                    </div>
                    <span className="tabular mt-1.5 block text-xs text-muted-foreground">{days}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent>{t('dashboard.reviews.share', { count: bin.count, total, days })}</TooltipContent>
              </Tooltip>
            </li>
          )
        })}
      </ol>
      <p className="mt-1 text-center text-xs text-muted-foreground">{t('dashboard.reviews.axis')}</p>
    </div>
  )
}
