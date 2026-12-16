import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAuth } from '@/lib/auth'
import { serverErrorMessage } from '@/lib/server-errors'
import { supabase } from '@/lib/supabase/client'
import { LoginForm } from '@/components/login-form'
import { AuthPage } from '@/components/auth-page'
import { FullPageSpinner } from '@/components/full-page-spinner'

const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD as string | undefined

const DEMO_ROLES = [
  {
    key: 'partner',
    email: 'partner@jeva.demo',
    person: 'Maya Gurung',
    where: 'demo.partnerWhere',
    can: 'demo.partnerCan',
  },
  {
    key: 'staff',
    email: 'staff@jeva.demo',
    person: 'Dana Whitfield',
    where: 'common.programStaff',
    can: 'demo.staffCan',
  },
] as const
// Admin is deliberately not a one-click role: it can create accounts, so its
// password is private (ADMIN_PASSWORD, never shipped to the browser).

export default function LoginPage() {
  const { t } = useTranslation()
  const { session, initializing } = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState<string | null>(null)

  if (initializing) return <FullPageSpinner />
  if (session) return <Navigate to="/" replace />

  const signInAs = async (email: string, key: string) => {
    if (!DEMO_PASSWORD) return
    setPending(key)
    const { error } = await supabase.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
    setPending(null)
    if (error) {
      toast.error(t('demo.openFailed', { message: serverErrorMessage(error.message) }))
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <AuthPage tagline={t('app.tagline')} footer={t('app.disclaimer')}>
        <LoginForm />

        {DEMO_PASSWORD && (
          <section aria-labelledby="demo-heading" className="mt-8">
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <h2 id="demo-heading" className="text-sm font-medium text-muted-foreground">
                {t('demo.heading')}
              </h2>
              <span className="h-px flex-1 bg-border" />
            </div>
            <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2">
              {DEMO_ROLES.map((d) => (
                <li key={d.key}>
                  <button
                    type="button"
                    onClick={() => signInAs(d.email, d.key)}
                    disabled={pending !== null}
                    className="group flex w-full items-center gap-4 rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-60"
                  >
                    <span className="w-16 shrink-0 text-sm font-semibold text-primary">{t(`role.${d.key}`)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium sm:truncate">
                        {d.person} <span className="font-normal text-muted-foreground">· {t(d.where)}</span>
                      </span>
                      <span className="block text-xs text-muted-foreground sm:truncate">{t(d.can)}</span>
                    </span>
                    {pending === d.key ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
                    ) : (
                      <ArrowRight
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden
                      />
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              {t('demo.note')}
            </p>
          </section>
        )}
    </AuthPage>
  )
}
