import { CircleCheck, CircleDashed, CircleX, Eye, MessageSquareWarning, Send } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { STATUS_META, type ReportStatus } from '@/lib/status'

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
  const meta = STATUS_META[status]
  const Icon = ICON[status]
  const t = meta.token
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        status === 'submitting' && 'border-dashed',
        className,
      )}
      style={{
        color: `var(--status-${t}-fg)`,
        backgroundColor: `var(--status-${t}-bg)`,
        borderColor: `color-mix(in oklab, var(--status-${t}-fg) 28%, transparent)`,
      }}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {meta.label}
    </span>
  )
}

export function StatusDot({ status, className }: { status: ReportStatus; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2.5 shrink-0 rounded-full', className)}
      style={{ backgroundColor: `var(--status-${STATUS_META[status].token}-fg)` }}
    />
  )
}

export { ICON as STATUS_ICON }
