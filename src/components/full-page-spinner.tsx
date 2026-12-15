import { Loader2 } from 'lucide-react'

export function FullPageSpinner() {
  return (
    <div className="grid min-h-svh place-items-center" role="status" aria-live="polite">
      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
      <span className="sr-only">Loading</span>
    </div>
  )
}
