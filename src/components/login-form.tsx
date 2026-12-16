// Supabase UI Library block (password-based-auth-react), adapted for JEVA:
// react-router navigation, no sign-up link (accounts come from an admin), JEVA copy.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { serverErrorMessage } from '@/lib/server-errors'
import { safeNextPath } from '@/lib/safe-next-path'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** Kept as a key or the raw message, and worded at render, so switching language rewords it too. */
type LoginError = { key: 'enterBoth' | 'enterEmail' | 'enterPassword' | 'badCredentials' } | { message: string }

export function LoginForm({ className, ...props }: React.ComponentPropsWithoutRef<'div'>) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<LoginError | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const supabase = createClient()
  const navigate = useNavigate()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError({ key: !email.trim() && !password ? 'enterBoth' : !email.trim() ? 'enterEmail' : 'enterPassword' })
      return
    }
    setIsLoading(true)
    setError(null)

    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      const next = new URLSearchParams(window.location.search).get('next')
      navigate(safeNextPath(next, '/'), { replace: true })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : ''
      setError(
        /invalid login credentials/i.test(message) ? { key: 'badCredentials' } : { message },
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold tracking-tight">{t('login.title')}</CardTitle>
          <CardDescription>{t('login.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} noValidate>
            <div className="flex flex-col gap-5">
              <div className="grid gap-2">
                <Label htmlFor="email">{t('login.email')}</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={t('login.emailPlaceholder')}
                  required
                  aria-invalid={!!error && !email.trim()}
                  aria-describedby={error ? 'login-error' : undefined}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <div className="flex items-center">
                  <Label htmlFor="password">{t('login.password')}</Label>
                  <Link
                    to="/forgot-password"
                    className="ml-auto inline-block text-sm text-primary underline-offset-4 hover:underline"
                  >
                    {t('login.forgot')}
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  aria-invalid={!!error && !password}
                  aria-describedby={error ? 'login-error' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              {error && (
                <p id="login-error" className="text-sm text-destructive" role="alert">
                  {'key' in error ? t(`login.${error.key}`) : serverErrorMessage(error.message)}
                </p>
              )}
              <Button type="submit" className="h-10 w-full" disabled={isLoading}>
                {isLoading ? t('login.submitting') : t('login.submit')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
