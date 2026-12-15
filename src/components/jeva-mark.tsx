import { cn } from '@/lib/utils'

/** JEVA wordmark: plain lettering in SEVA plum. Deliberately not a logo, so it can't be mistaken for SEVA's. */
export function JevaMark({ className }: { className?: string }) {
  return (
    <span className={cn('font-semibold tracking-[0.18em] text-primary', className)} aria-label="JEVA">
      JEVA
    </span>
  )
}
