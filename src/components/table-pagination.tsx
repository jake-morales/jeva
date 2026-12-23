import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { pageButtons, type Page } from '@/lib/report-list'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/** The strip under a table: which rows are showing, and the way to the others. */
export function TablePagination({ page: p, onPage }: { page: Page<unknown>; onPage: (page: number) => void }) {
  const { t } = useTranslation()

  // aria-disabled rather than disabled, so the button keeps keyboard focus on reaching the first or last page.
  const step = (to: number, label: string, Icon: typeof ChevronLeft) => {
    const off = to < 1 || to > p.pageCount
    return (
      <Button variant="ghost" size="icon" aria-label={label} aria-disabled={off} className="aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent" onClick={() => !off && onPage(to)}>
        <Icon aria-hidden />
      </Button>
    )
  }

  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border px-2 py-2 text-sm text-muted-foreground">
      <p className="tabular" role="status">
        {t('reports.pagination.range', { from: p.from, to: p.to, total: p.total })}
      </p>
      {p.pageCount > 1 && (
        <nav aria-label={t('reports.pagination.label')} className="flex items-center gap-1">
          {step(p.page - 1, t('reports.pagination.previous'), ChevronLeft)}
          <span className="tabular px-1 sm:hidden">{t('reports.pagination.pageOf', { page: p.page, total: p.pageCount })}</span>
          <div className="hidden items-center gap-1 sm:flex">
            {pageButtons(p.page, p.pageCount).map((n, i) =>
              n === 'gap' ? (
                <span key={`gap-${i}`} className="w-8 text-center" aria-hidden>
                  …
                </span>
              ) : (
                <Button
                  key={n}
                  variant="ghost"
                  className={cn('tabular min-w-8 px-1.5', n === p.page && 'bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground')}
                  aria-label={t('reports.pagination.page', { page: n })}
                  aria-current={n === p.page ? 'page' : undefined}
                  onClick={() => onPage(n)}
                >
                  {n}
                </Button>
              ),
            )}
          </div>
          {step(p.page + 1, t('reports.pagination.next'), ChevronRight)}
        </nav>
      )}
    </div>
  )
}
