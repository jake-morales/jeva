import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase/client'
import { LoginForm } from '@/components/login-form'
import { JevaMark } from '@/components/jeva-mark'
import { FullPageSpinner } from '@/components/full-page-spinner'

const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD as string | undefined

const DEMO_ROLES = [
  {
    key: 'partner',
    role: 'Partner',
    email: 'partner@jeva.demo',
    person: 'Maya Gurung',
    where: 'Himalaya Sight Collective, Nepal',
    can: 'Create reports, attach files, send them for review',
  },
  {
    key: 'staff',
    role: 'Staff',
    email: 'staff@jeva.demo',
    person: 'Dana Whitfield',
    where: 'Program staff',
    can: 'Review reports and watch the live dashboard',
  },
] as const
// Admin is deliberately not a one-click role: it can create accounts, so its
// password is private (ADMIN_PASSWORD, never shipped to the browser).

export default function LoginPage() {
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
      toast.error(`Couldn’t open the demo account: ${error.message}`)
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <div className="flex min-h-svh flex-col items-center bg-background px-5 py-12 md:py-20">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 text-center">
          <JevaMark className="text-2xl" />
          <p className="mt-2 text-sm text-muted-foreground">Partner reporting for eye-care programs</p>
        </div>

        <LoginForm />

        {DEMO_PASSWORD && (
          <section aria-labelledby="demo-heading" className="mt-8">
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <h2 id="demo-heading" className="text-sm font-medium text-muted-foreground">
                Or try a demo role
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
                    <span className="w-16 shrink-0 text-sm font-semibold text-primary">{d.role}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium sm:truncate">
                        {d.person} <span className="font-normal text-muted-foreground">· {d.where}</span>
                      </span>
                      <span className="block text-xs text-muted-foreground sm:truncate">{d.can}</span>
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
              Demo accounts share the same live data, so changes you make are seen by the other roles. Admin access, which
              can create accounts, is shared on request.
            </p>
          </section>
        )}
      </div>

      <p className="mt-auto pt-12 text-center text-xs text-muted-foreground">
        An independent demo inspired by SEVA Foundation’s partner model. Not an official SEVA tool.
      </p>
    </div>
  )
}
