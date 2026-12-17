import { useState } from 'react'
import { AlertTriangle, Check, CloudOff, Copy, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAuth } from '@/lib/auth'
import { useDraftState } from '@/hooks/use-report-draft'
import {
  MAX_SECTION_LENGTH,
  SECTIONS,
  discardUnsentText,
  sectionStatus,
  unsentText,
  type ReportDraft,
  type SectionKey,
  type SectionRow,
  type SectionStatus,
} from '@/lib/report-draft'
import { serverErrorMessage } from '@/lib/server-errors'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const NOTICE = {
  backgroundColor: 'var(--status-changes-bg)',
  borderColor: 'color-mix(in oklab, var(--status-changes-fg) 25%, transparent)',
}

/** The sections a partner writes. Saves by itself; `locked` holds the text still while it is being sent. */
export function ReportForm({ draft, locked }: { draft: ReportDraft; locked: boolean }) {
  const { t } = useTranslation()
  const state = useDraftState(draft)
  const [switching, setSwitching] = useState(false)
  if (!state) return null
  const viewer = state.role === 'viewer'

  return (
    <div className="space-y-6">
      {viewer && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4" style={NOTICE} role="status">
          <p className="min-w-0 flex-1 basis-60 text-sm">{t('form.otherTab.body')}</p>
          <Button
            size="sm"
            disabled={switching}
            onClick={() => {
              setSwitching(true)
              draft.takeOver()
              setTimeout(() => setSwitching(false), 3000)
            }}
          >
            {switching && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t('form.otherTab.editHere')}
          </Button>
        </div>
      )}

      {SECTIONS.map((key) => {
        const section = state.sections[key]
        const id = `section-${key}`
        return (
          <div key={key} className="grid gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <Label htmlFor={id}>{t(`form.section.${key}.label`)}</Label>
              <SaveStatus status={sectionStatus(state, key)} />
            </div>
            <p id={`${id}-hint`} className="text-xs text-muted-foreground">
              {t(`form.section.${key}.hint`)}
            </p>
            <Textarea
              id={id}
              aria-describedby={`${id}-hint`}
              className={cn('max-h-[32rem] min-h-36 leading-relaxed', viewer && 'bg-muted/50')}
              value={section.body}
              maxLength={MAX_SECTION_LENGTH}
              readOnly={state.role !== 'editor' || locked}
              onChange={(e) => draft.edit(key, e.target.value)}
              onBlur={() => void draft.flush()}
            />
            {section.body.length >= MAX_SECTION_LENGTH && (
              <p className="text-xs text-destructive">{t('form.tooLong', { max: MAX_SECTION_LENGTH.toLocaleString() })}</p>
            )}
            {section.error && <p className="text-xs text-destructive">{serverErrorMessage(section.error)}</p>}
            {section.conflict && !viewer && (
              <div className="rounded-lg border p-4" style={NOTICE} role="alert">
                <p className="text-sm font-medium">{t('form.conflict.title')}</p>
                <p className="mt-1 text-sm">{t('form.conflict.body')}</p>
                <p className="mt-3 max-h-60 overflow-y-auto rounded-md border border-border bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap">
                  {section.conflict.body || t('form.empty')}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => draft.resolveConflict(key, 'mine')}>
                    {t('form.conflict.keepMine')}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => draft.resolveConflict(key, 'theirs')}>
                    {t('form.conflict.keepTheirs')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

const STATUS_ICON: Partial<Record<SectionStatus, typeof Check>> = {
  saved: Check,
  device: CloudOff,
  unsafe: AlertTriangle,
  failed: AlertTriangle,
  conflict: AlertTriangle,
}

function SaveStatus({ status }: { status: SectionStatus }) {
  const { t } = useTranslation()
  if (status === 'empty') return null
  const Icon = STATUS_ICON[status]
  const warn = status === 'unsafe' || status === 'failed' || status === 'conflict'
  return (
    <span className={cn('flex items-center gap-1.5 text-xs', warn ? 'font-medium text-destructive' : 'text-muted-foreground')}>
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {t(`form.status.${status}`)}
    </span>
  )
}

/** The same sections, for staff and for partners whose report is with the foundation. */
export function ReportText({ rows }: { rows: SectionRow[] }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-5 rounded-lg border border-border p-4">
      {SECTIONS.map((key) => {
        const body = rows.find((r) => r.section === key)?.body.trim()
        return (
          <div key={key}>
            <h3 className="text-sm font-semibold">{t(`form.section.${key}.label`)}</h3>
            <p className={cn('mt-1 text-sm leading-relaxed whitespace-pre-wrap break-words', !body && 'text-muted-foreground')}>{body || t('form.empty')}</p>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Text typed on this device that never reached the server, for a report that can't be edited now
 * (for example, it was sent from another computer meanwhile). Shown so it is never silently lost.
 */
export function UnsentText({ reportId, rows }: { reportId: string; rows: SectionRow[] }) {
  const { t } = useTranslation()
  const { session } = useAuth()
  const [, refresh] = useState(0)
  const userId = session?.user.id
  if (!userId) return null
  const unsent = unsentText(userId, reportId).filter((u) => u.body.trim() && u.body !== rows.find((r) => r.section === u.section)?.body)
  if (unsent.length === 0) return null

  const copy = async (body: string) => {
    await navigator.clipboard.writeText(body)
    toast.success(t('accounts.copied'))
  }
  const discard = (section: SectionKey) => {
    discardUnsentText(userId, reportId, section)
    refresh((n) => n + 1)
  }

  return (
    <div className="rounded-lg border p-4" style={NOTICE}>
      <p className="text-sm font-medium">{t('form.unsent.title')}</p>
      <p className="mt-1 text-sm">{t('form.unsent.body')}</p>
      {unsent.map(({ section, body }) => (
        <div key={section} className="mt-4">
          <h3 className="text-sm font-semibold">{t(`form.section.${section}.label`)}</h3>
          <p className="mt-1 max-h-60 overflow-y-auto rounded-md border border-border bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap">{body}</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void copy(body)}>
              <Copy className="size-3.5" aria-hidden /> {t('form.unsent.copy')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => discard(section)}>
              {t('form.unsent.discard')}
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}
