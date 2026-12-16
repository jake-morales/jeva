import type { ReactNode } from 'react'

import { JevaMark } from '@/components/jeva-mark'
import { LanguageSwitcher } from '@/components/language-switcher'

/** Frame for the signed-out screens: language switcher in the top corner, wordmark, then a narrow column. */
export function AuthPage({ tagline, footer, children }: { tagline?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center bg-background px-5 pb-12 md:pb-20">
      <div className="flex w-full justify-end py-4">
        <LanguageSwitcher />
      </div>
      <div className="w-full max-w-[420px] pt-4 md:pt-8">
        <div className="mb-8 text-center">
          <JevaMark className="text-2xl" />
          {tagline && <p className="mt-2 text-sm text-muted-foreground">{tagline}</p>}
        </div>
        {children}
      </div>
      {footer && <p className="mt-auto pt-12 text-center text-xs text-muted-foreground">{footer}</p>}
    </div>
  )
}
