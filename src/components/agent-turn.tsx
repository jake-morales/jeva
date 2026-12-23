import { useId, useState } from 'react'
import { Check, ChevronRight, Copy, Info, Loader2, RotateCw, TriangleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isAbandoned, isAgentModel, useRerun, type AgentQuery, type AgentStatement, type AgentStep, type AgentTurn } from '@/lib/agent'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function AgentQuestion({ text }: { text: string }) {
  return <h2 className="text-base font-semibold break-words whitespace-pre-wrap">{text}</h2>
}

/** What the Agent is doing right now. */
export function AgentProgress({ steps }: { steps: AgentStep[] }) {
  const { t } = useTranslation()
  const waiting = steps.every((s) => s.state !== 'running')
  return (
    <ul className="mt-3 grid gap-1.5 text-sm text-muted-foreground" aria-live="polite">
      {steps.map((s) => (
        <li key={s.position} className="flex items-start gap-2">
          <StepIcon state={s.state} />
          <span className="min-w-0 break-words">
            {s.purpose}
            {s.state === 'failed' && ` (${t('agent.queryFailed')})`}
          </span>
        </li>
      ))}
      {waiting && (
        <li className="flex items-start gap-2">
          <StepIcon state="running" />
          {t(steps.some((s) => s.state === 'done') ? 'agent.writing' : 'agent.thinking')}
        </li>
      )}
    </ul>
  )
}

function StepIcon({ state }: { state: AgentStep['state'] }) {
  const Icon = state === 'running' ? Loader2 : state === 'done' ? Check : X
  return <Icon className={cn('mt-0.5 size-4 shrink-0', state === 'running' && 'animate-spin')} aria-hidden />
}

/** One saved question with its answer and the evidence for it. */
export function AgentTurnView({ turn }: { turn: AgentTurn }) {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())

  const toggle = (position: number) =>
    setOpen((now) => {
      const next = new Set(now)
      if (!next.delete(position)) next.add(position)
      return next
    })
  const show = (position: number) => {
    setOpen((now) => new Set(now).add(position))
    // After the panel has opened, so it scrolls to its final place
    requestAnimationFrame(() => {
      const button = document.getElementById(`${id}-${position}`)
      button?.scrollIntoView({ block: 'nearest' })
      button?.focus({ preventScroll: true })
    })
  }

  const abandoned = isAbandoned(turn)
  if (turn.status === 'running' && !abandoned) {
    return (
      <article>
        <AgentQuestion text={turn.question} />
        <AgentProgress steps={turn.queries.map((q) => ({ position: q.position, purpose: q.purpose, state: q.error === null ? 'done' : 'failed' }))} />
      </article>
    )
  }

  const answered = turn.status === 'answered'
  const code = abandoned ? 'timeout' : (turn.error_code as 'timeout' | 'declined' | 'unavailable' | 'bad_format' | null)
  const problem =
    turn.status === 'unsupported'
      ? t(turn.queries.length ? 'agent.unsupported' : 'agent.unsupportedNoQueries')
      : t(`agent.error.${code ?? 'unavailable'}`)

  return (
    <article>
      <AgentQuestion text={turn.question} />
      {answered ? (
        <div className="mt-3 grid grid-cols-1 gap-3 text-sm leading-relaxed">
          {turn.statements.map((s, i) => (
            <Statement key={i} statement={s} onCite={show} />
          ))}
        </div>
      ) : (
        <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed">
          <TriangleAlert className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {problem}
        </p>
      )}
      <p className="tabular mt-3 text-xs text-muted-foreground">
        {t('agent.answeredBy', {
          model: isAgentModel(turn.model) ? t(`agent.modelName.${turn.model}`) : turn.model,
          time: formatDateTime(turn.finished_at ?? turn.created_at),
        })}
      </p>
      {turn.queries.length > 0 && (
        <section className="mt-4">
          <h3 className="text-sm font-semibold">{t(answered ? 'agent.evidence' : 'agent.evidenceTried')}</h3>
          <ol className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border">
            {turn.queries.map((q) => (
              <Evidence key={q.id} id={`${id}-${q.position}`} query={q} open={open.has(q.position)} onToggle={() => toggle(q.position)} />
            ))}
          </ol>
        </section>
      )}
    </article>
  )
}

// Text is rendered as plain text on purpose: a link or image written into a report could
// otherwise be used to send data somewhere else.
function Statement({ statement, onCite }: { statement: AgentStatement; onCite: (position: number) => void }) {
  const { t } = useTranslation()
  if (statement.kind !== 'fact') {
    return (
      <p className="flex items-start gap-2 text-muted-foreground">
        <Info className="mt-1 size-4 shrink-0" aria-hidden />
        <span className="min-w-0 break-words whitespace-pre-wrap">
          <span className="font-medium">{t(`agent.${statement.kind}`)}:</span> {statement.text}
        </span>
      </p>
    )
  }
  return (
    <p className="break-words whitespace-pre-wrap">
      {statement.text}
      {statement.queries.map((n) => (
        <button
          key={n}
          type="button"
          aria-label={t('agent.cite', { number: n })}
          title={t('agent.cite', { number: n })}
          className="tabular ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 align-text-bottom text-xs font-medium text-accent-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => onCite(n)}
        >
          {n}
        </button>
      ))}
    </p>
  )
}

function Evidence({ id, query, open, onToggle }: { id: string; query: AgentQuery; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const rerun = useRerun()
  const [copied, setCopied] = useState(false)
  const latest = rerun.data ?? query
  const changed = rerun.data && JSON.stringify([rerun.data.columns, rerun.data.rows]) !== JSON.stringify([query.columns, query.rows])

  const copy = async () => {
    await navigator.clipboard.writeText(query.sql)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <li>
      <button
        id={id}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        className="flex w-full items-start gap-2 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onClick={onToggle}
      >
        <ChevronRight className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden />
        <span className="tabular font-medium">{query.position}</span>
        <span className="min-w-0 flex-1 break-words">{query.purpose}</span>
        <span className="tabular shrink-0 text-muted-foreground">
          {query.error !== null
            ? t('agent.failed')
            : query.truncated
              ? t('agent.rowsCut', { count: query.rows.length })
              : t('agent.rows', { count: query.rows.length })}
        </span>
      </button>
      {open && (
        <div id={`${id}-panel`} className="border-t border-border px-4 pt-3 pb-4">
          <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap" tabIndex={0}>
            {query.sql}
          </pre>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={copy}>
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? t('agent.copied') : t('agent.copySql')}
            </Button>
            {query.error === null && (
              <Button variant="outline" size="sm" disabled={rerun.isPending} onClick={() => rerun.mutate(query.id)}>
                <RotateCw className={cn('size-4', rerun.isPending && 'animate-spin')} aria-hidden />
                {t('agent.runAgain')}
              </Button>
            )}
            <p className="tabular text-xs text-muted-foreground" aria-live="polite">
              {rerun.data
                ? `${t('agent.ranAgain', { time: formatDateTime(rerun.data.ran_at) })} · ${t(changed ? 'agent.different' : 'agent.same')}`
                : t('agent.ran', { time: formatDateTime(query.ran_at) })}
            </p>
          </div>
          {rerun.error && (
            <p className="mt-2 text-sm text-destructive" role="alert">
              {rerun.error.message}
            </p>
          )}
          {query.error !== null ? (
            <p className="mt-3 text-sm break-words text-destructive">{query.error}</p>
          ) : (
            <Results columns={latest.columns} rows={latest.rows} truncated={latest.truncated} />
          )}
        </div>
      )}
    </li>
  )
}

function Results({ columns, rows, truncated }: { columns: string[]; rows: unknown[][]; truncated: boolean }) {
  const { t } = useTranslation()
  if (rows.length === 0) return <p className="mt-3 text-sm text-muted-foreground">{t('agent.noRows')}</p>
  return (
    <>
      <div className="mt-3 max-h-96 overflow-auto rounded-md border border-border">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              {columns.map((c, i) => (
                <TableHead key={i}>{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => (
              <TableRow key={i}>
                {row.map((cell, j) => (
                  <TableCell key={j} className="tabular max-w-md align-top break-words whitespace-pre-wrap">
                    {cell === null ? '—' : typeof cell === 'object' ? JSON.stringify(cell) : String(cell)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {truncated && <p className="mt-2 text-xs text-muted-foreground">{t('agent.rowsCutNote')}</p>}
    </>
  )
}
