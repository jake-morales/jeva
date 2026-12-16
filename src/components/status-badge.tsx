import { CircleCheck, CircleDashed, CircleX, Eye, MessageSquareWarning, Send } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import { STATUS_TOKEN, type ReportStatus } from '@/lib/status'

const ICON: Record<ReportStatus, LucideIcon> = {
  submitting: CircleDashed,
  submitted: Send,
  under_review: Eye,
  changes_requested: MessageSquareWarning,
  approved: CircleCheck,
  rejected: CircleX,
}

/** Status pill: colour, icon and border form all differ, so it reads without colour too. */
export function StatusBadge({ status, className }: { status: ReportStatus; className?: string }) {
  const { t } = useTranslation()
  const Icon = ICON[status]
  const token = STATUS_TOKEN[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        status === 'submitting' && 'border-dashed',
        className,
      )}
      style={{
        color: `var(--status-${token}-fg)`,
        backgroundColor: `var(--status-${token}-bg)`,
        borderColor: `color-mix(in oklab, var(--status-${token}-fg) 28%, transparent)`,
      }}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {t(`status.${status}.label`)}
    </span>
  )
}

export function StatusDot({ status, className }: { status: ReportStatus; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2.5 shrink-0 rounded-full', className)}
      style={{ backgroundColor: `var(--status-${STATUS_TOKEN[status]}-fg)` }}
    />
  )
}

export { ICON as STATUS_ICON }
