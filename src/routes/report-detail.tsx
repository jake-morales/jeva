import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, Check as CheckIcon, Download, FileSpreadsheet, FileText, Loader2, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useAuth, isStaffRole } from '@/lib/auth'
import {
  downloadDocument,
  useDecideReport,
  useReopenReport,
  useRemoveDocument,
  useReport,
  useReportSections,
  useStartReview,
  useSubmitReport,
  type ReportDetail,
} from '@/lib/queries'
import { STATUS_FILL, STATUS_TOKEN, reportCode, type DocumentKind, type ReportStatus } from '@/lib/status'
import { formatBytes, formatDateTime, formatDuration, timeAgo } from '@/lib/format'
import { serverErrorMessage } from '@/lib/server-errors'
import type { ReportDraft } from '@/lib/report-draft'
import type { ListView } from '@/lib/report-list'
import { allSectionsFilled, useDraftState, useReportDraft } from '@/hooks/use-report-draft'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/app-shell'
import { StatusBadge } from '@/components/status-badge'
import { StatusEventText } from '@/components/status-event-text'
import { ReportForm, ReportText, UnsentText } from '@/components/report-form'
import { DocumentUploader } from '@/components/document-uploader'
import { RealtimeAvatarStack } from '@/components/realtime-avatar-stack'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

export default function ReportDetailPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { profile } = useAuth()
  const { data: report, isLoading, error } = useReport(id)
  const staff = isStaffRole(profile?.role)
  const listState = useListState()

  if (isLoading) {
    return (
      <div className="space-y-4 px-5 py-8 md:px-8">
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-4 w-56" />
        <Skeleton className="mt-8 h-48 w-full" />
      </div>
    )
  }
  if (error || !report) {
    return (
      <div className="px-5 py-12 md:px-8">
        <h1 className="text-lg font-semibold">{t('report.notFound')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {error ? serverErrorMessage(error.message) : t('report.notFoundBody')}
        </p>
        <Button variant="outline" className="mt-4" asChild>
          <Link to="/reports" state={listState}>{t('report.back')}</Link>
        </Button>
      </div>
    )
  }

  return <ReportView key={report.id} report={report} staff={staff} />
}

/** The filters, sort and page the reports list had, so going back returns to the same place. */
function useListState() {
  const state = useLocation().state as { list?: ListView } | null
  return { list: state?.list }
}

function ReportView({ report, staff }: { report: ReportDetail; staff: boolean }) {
  const { t } = useTranslation()
  const { session } = useAuth()
  const listState = useListState()
  const [sending, setSending] = useState(false)
  const sections = useReportSections(report.id)
  const code = reportCode(report.organization?.name, report.reporting_period, report.id)
  const editable = !staff && report.status === 'submitting'
  const draft = useReportDraft(report.id, session?.user.id, sections.data, editable)
  // Reports sent before the form existed have files only.
  const showText = editable || report.status === 'submitting' || !!sections.data?.length

  return (
    <>
      <PageHeader
        title={report.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="tabular font-mono text-xs">{code}</span>
            <span aria-hidden>·</span>
            <span>{report.organization?.name}</span>
            <span aria-hidden>·</span>
            <span>{report.reporting_period}</span>
          </span>
        }
        actions={
          <>
            {staff && <RealtimeAvatarStack roomName={`report-${report.id}`} />}
            <StatusBadge status={report.status} className="text-sm" />
          </>
        }
      >
        <Button variant="link" asChild className="mt-2 -ml-3 h-auto px-3 text-muted-foreground">
          <Link to="/reports" state={listState}>
            <ArrowLeft className="size-3.5" aria-hidden /> {t('report.all')}
          </Link>
        </Button>
      </PageHeader>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 px-5 py-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-8">
          <NextStep report={report} staff={staff} />

          {!staff && !editable && sections.data && <UnsentText reportId={report.id} rows={sections.data} />}

          {showText && (
            <section aria-labelledby="text-heading">
              <h2 id="text-heading" className="text-base font-semibold">
                {t('form.title')}
              </h2>
              {editable && <p className="mt-0.5 text-sm text-muted-foreground">{t('form.hint')}</p>}
              <div className="mt-4">
                {editable && draft ? (
                  <ReportForm draft={draft} locked={sending} />
                ) : sections.error && !sections.data ? (
                  <p className="text-sm text-destructive">{t('form.loadFailed', { message: serverErrorMessage(sections.error.message) })}</p>
                ) : !editable && sections.data ? (
                  <ReportText rows={sections.data} />
                ) : (
                  <Skeleton className="h-48 w-full" />
                )}
              </div>
            </section>
          )}

          <section aria-labelledby="docs-heading">
            <h2 id="docs-heading" className="text-base font-semibold">
              {t('report.documents')}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {editable
                ? t('report.documentsHint.editable')
                : !staff && report.status === 'changes_requested'
                  ? t('report.documentsHint.reopen')
                  : staff
                    ? t('report.documentsHint.staff')
                    : t('report.documentsHint.locked')}
            </p>
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
              {(['narrative', 'financial'] as DocumentKind[]).map((kind) => (
                <DocumentGroup key={kind} report={report} kind={kind} editable={editable} />
              ))}
            </div>
          </section>

          <History report={report} />
        </div>

        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          {staff ? <StaffActions report={report} /> : <PartnerActions report={report} draft={draft} sending={sending} onSending={setSending} />}
          <Facts report={report} />
        </aside>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------

function latestComment(report: ReportDetail) {
  return [...report.events].reverse().find((e) => e.comment && (e.to_status === 'changes_requested' || e.to_status === 'rejected' || e.to_status === 'approved'))
}

function NextStep({ report, staff }: { report: ReportDetail; staff: boolean }) {
  const { t } = useTranslation()
  const decision = latestComment(report)
  const showComment =
    decision && decision.to_status === report.status && (report.status === 'changes_requested' || report.status === 'rejected' || report.status === 'approved')
  const attention = !staff && (report.status === 'changes_requested' || report.status === 'submitting')
  const token = STATUS_TOKEN[report.status]
  return (
    <div
      className="rounded-lg border p-4"
      style={
        attention || showComment
          ? {
              backgroundColor: `var(--status-${token}-bg)`,
              borderColor: `color-mix(in oklab, var(--status-${token}-fg) 25%, transparent)`,
            }
          : undefined
      }
    >
      <p className="text-sm font-medium">
        {staff && report.status === 'under_review'
          ? `${t('report.inReviewSince', { date: formatDateTime([...report.events].reverse().find((e) => e.to_status === 'under_review')?.created_at) })}${report.reviewer ? ` · ${report.reviewer.full_name}` : ''}`
          : t(`status.${report.status}.${staff ? 'staffNext' : 'partnerNext'}`)}
      </p>
      {showComment && decision && (
        <figure className="mt-3 border-t pt-3" style={{ borderColor: `color-mix(in oklab, var(--status-${token}-fg) 20%, transparent)` }}>
          <blockquote className="text-sm leading-relaxed whitespace-pre-line">“{decision.comment}”</blockquote>
          <figcaption className="mt-1.5 text-xs text-muted-foreground">
            {decision.actor?.full_name ?? t('common.reviewer')}, {formatDateTime(decision.created_at)}
          </figcaption>
        </figure>
      )}
    </div>
  )
}

function DocumentGroup({ report, kind, editable }: { report: ReportDetail; kind: DocumentKind; editable: boolean }) {
  const { t } = useTranslation()
  const docs = report.documents.filter((d) => d.kind === kind)
  const remove = useRemoveDocument()
  const Icon = kind === 'narrative' ? FileText : FileSpreadsheet
  return (
    <div className="rounded-lg border border-border">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" aria-hidden />
          {t(`kind.${kind}`)}
        </h3>
        <span className={cn('text-xs', docs.length ? 'text-muted-foreground' : 'font-medium')} style={docs.length ? undefined : { color: 'var(--status-changes-fg)' }}>
          {docs.length ? t('report.fileCount', { count: docs.length }) : t('report.required')}
        </span>
      </div>
      <ul className="divide-y divide-border">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={d.file_name}>
                {d.file_name}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatBytes(d.size_bytes)} · {d.uploader?.full_name ?? t('role.partner')} · {timeAgo(d.created_at)}
              </p>
            </div>
            <Button variant="ghost" size="icon" className="size-8" onClick={() => downloadDocument(d.storage_path, d.file_name)} aria-label={t('report.download', { file: d.file_name })}>
              <Download className="size-4" aria-hidden />
            </Button>
            {editable && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate(d)}
                aria-label={t('report.remove', { file: d.file_name })}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            )}
          </li>
        ))}
        {docs.length === 0 && !editable && <li className="px-4 py-3 text-sm text-muted-foreground">{t('report.noFiles')}</li>}
      </ul>
      {editable && report.organization && (
        <div className="border-t border-border p-3">
          <DocumentUploader reportId={report.id} organizationId={report.organization.id} kind={kind} />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

function PartnerActions({
  report,
  draft,
  sending,
  onSending,
}: {
  report: ReportDetail
  draft: ReportDraft | null
  sending: boolean
  onSending: (sending: boolean) => void
}) {
  const { t } = useTranslation()
  const submit = useSubmitReport()
  const reopen = useReopenReport()
  const text = useDraftState(draft)
  const hasText = allSectionsFilled(text)
  const hasNarrative = report.documents.some((d) => d.kind === 'narrative')
  const hasFinancial = report.documents.some((d) => d.kind === 'financial')

  if (report.status === 'submitting') {
    const otherTab = text?.role === 'viewer'
    const ready = hasText && hasNarrative && hasFinancial && text?.role === 'editor'
    const send = async () => {
      onSending(true)
      try {
        // The reviewer must get the text that is on screen, so it all has to arrive first.
        // Checked here too because a paused request would otherwise send itself later, unseen.
        if (!(await draft?.flush()) || !navigator.onLine) {
          toast.error(t('form.notSynced'))
          return
        }
        await submit.mutateAsync(report.id).catch(() => {}) // the hook shows the error
      } finally {
        onSending(false)
      }
    }
    return (
      <Panel title={t('report.send.title')}>
        <ul className="space-y-1.5 text-sm">
          <Check done={hasText}>{t('report.send.textFilled')}</Check>
          <Check done={hasNarrative}>{t('report.send.narrativeAttached')}</Check>
          <Check done={hasFinancial}>{t('report.send.financialAttached')}</Check>
        </ul>
        <Button className="mt-4 w-full" disabled={!ready || sending} onClick={() => void send()}>
          {sending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t('report.send.submit')}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">{t(otherTab ? 'form.otherTab.send' : 'report.send.hint')}</p>
      </Panel>
    )
  }
  if (report.status === 'changes_requested') {
    return (
      <Panel title={t('report.resend.title')}>
        <p className="text-sm text-muted-foreground">{t('report.resend.body')}</p>
        <Button className="mt-4 w-full" disabled={reopen.isPending} onClick={() => reopen.mutate(report.id)}>
          {reopen.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t('report.resend.submit')}
        </Button>
      </Panel>
    )
  }
  return null
}

function StaffActions({ report }: { report: ReportDetail }) {
  const { t } = useTranslation()
  const start = useStartReview()
  const decide = useDecideReport()
  const [decision, setDecision] = useState<'approved' | 'changes_requested' | 'rejected' | null>(null)
  const [comment, setComment] = useState('')
  const needsComment = decision === 'changes_requested' || decision === 'rejected'

  if (report.status === 'submitted') {
    return (
      <Panel title={t('report.review.title')}>
        <p className="text-sm text-muted-foreground">{t('report.review.body')}</p>
        <Button className="mt-4 w-full" disabled={start.isPending} onClick={() => start.mutate(report.id)}>
          {start.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t('report.review.submit')}
        </Button>
      </Panel>
    )
  }
  if (report.status !== 'under_review') return null

  const options = ['approved', 'changes_requested', 'rejected'] as const

  return (
    <Panel title={t('report.decision.title')}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!decision) return
          decide.mutate({ id: report.id, decision, comment: comment.trim() || undefined }, { onSuccess: () => setComment('') })
        }}
      >
        <fieldset>
          <legend className="sr-only">{t('report.decision.title')}</legend>
          <div className="space-y-1.5">
            {options.map((o) => (
              <label
                key={o}
                className={cn(
                  'flex cursor-pointer gap-3 rounded-md border border-border px-3 py-2.5 transition-colors hover:bg-muted/60',
                  decision === o && 'border-primary bg-accent',
                )}
              >
                <input
                  type="radio"
                  name="decision"
                  value={o}
                  checked={decision === o}
                  onChange={() => setDecision(o)}
                  className="mt-0.5 accent-[var(--seva-plum)]"
                />
                <span>
                  <span className="block text-sm font-medium">{t(`report.decision.${o}.label`)}</span>
                  <span className="block text-xs text-muted-foreground">{t(`report.decision.${o}.hint`)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 grid gap-1.5">
          <Label htmlFor="comment">
            {t('report.decision.comment')}{' '}
            {needsComment ? <span className="text-destructive">{t('report.decision.required')}</span> : <span className="font-normal text-muted-foreground">{t('report.decision.optional')}</span>}
          </Label>
          <Textarea
            id="comment"
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={needsComment ? t('report.decision.requiredPlaceholder') : t('report.decision.optionalPlaceholder')}
          />
        </div>
        <Button type="submit" className="mt-4 w-full" disabled={!decision || decide.isPending || (needsComment && !comment.trim())}>
          {decide.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {decision ? t(`report.decision.${decision}.submit`) : t('report.decision.choose')}
        </Button>
      </form>
    </Panel>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Check({ done, children }: { done: boolean; children: React.ReactNode }) {
  const { t } = useTranslation()
  return (
    <li className={cn('flex items-center gap-2', !done && 'text-muted-foreground')}>
      <span
        aria-hidden
        className={cn('grid size-4 place-items-center rounded-full border text-[10px]', done ? 'border-transparent text-white' : 'border-dashed border-muted-foreground/50')}
        style={done ? { backgroundColor: 'var(--status-approved-fg)' } : undefined}
      >
        {done && <CheckIcon className="size-3" strokeWidth={3} />}
      </span>
      <span>
        {children}
        <span className="sr-only">{' '}
          {done ? t('report.send.done') : t('report.send.missing')}
        </span>
      </span>
    </li>
  )
}

function Facts({ report }: { report: ReportDetail }) {
  const { t } = useTranslation()
  const rows: [string, React.ReactNode][] = [
    [t('report.facts.partner'), `${report.organization?.name ?? ''}${report.organization?.country ? `, ${report.organization.country}` : ''}`],
    [t('report.facts.createdBy'), report.created_by_profile?.full_name ?? '—'],
    [t('report.facts.submitted'), report.submitted_at ? formatDateTime(report.submitted_at) : '—'],
    [t('report.facts.reviewer'), report.reviewer?.full_name ?? '—'],
    [t('report.facts.decided'), report.decided_at ? formatDateTime(report.decided_at) : '—'],
  ]
  return (
    <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 rounded-lg border border-border p-4 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

// ---------------------------------------------------------------------------

function History({ report }: { report: ReportDetail }) {
  const { t } = useTranslation()
  // Each step's bar is drawn to exact scale: time spent in that status / longest step.
  const steps = useMemo(() => {
    const ev = report.events
    return ev.map((e, i) => {
      const end = i + 1 < ev.length ? new Date(ev[i + 1]!.created_at).getTime() : Date.now()
      return { event: e, ms: Math.max(0, end - new Date(e.created_at).getTime()), current: i === ev.length - 1 }
    })
  }, [report.events])
  const longest = Math.max(1, ...steps.map((s) => s.ms))

  return (
    <section aria-labelledby="history-heading">
      <h2 id="history-heading" className="text-base font-semibold">
        {t('report.history.title')}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('report.history.description')}</p>
      <ol className="mt-4 divide-y divide-border rounded-lg border border-border">
        {[...steps].reverse().map(({ event: e, ms, current }) => (
          <li key={e.id} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
            <div>
              <StatusBadge status={e.to_status as ReportStatus} />
            </div>
            <div className="min-w-0">
              <p className="text-sm">
                <StatusEventText actor={e.actor?.full_name} from={e.from_status as ReportStatus | null} to={e.to_status as ReportStatus} />
                <span className="text-muted-foreground"> · {formatDateTime(e.created_at)}</span>
              </p>
              {e.comment && <p className="mt-1 text-sm whitespace-pre-line text-foreground/90">“{e.comment}”</p>}
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(2, (ms / longest) * 100)}%`,
                      backgroundColor: STATUS_FILL[e.to_status as ReportStatus],
                    }}
                  />
                </div>
                <span className="tabular w-36 shrink-0 text-right text-xs text-muted-foreground">
                  {current ? t('report.history.soFar', { duration: formatDuration(ms) }) : formatDuration(ms)}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
