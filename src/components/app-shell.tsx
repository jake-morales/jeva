import { NavLink, Outlet } from 'react-router-dom'
import { FileText, LayoutDashboard, LogOut, Sparkles, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useAuth, isStaffRole } from '@/lib/auth'
import { useRealtimeReports } from '@/lib/queries'
import { useSignOut } from '@/hooks/use-sign-out'
import { cn } from '@/lib/utils'
import { JevaMark } from '@/components/jeva-mark'
import { LanguageSwitcher } from '@/components/language-switcher'
import { CurrentUserAvatar } from '@/components/current-user-avatar'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export function AppShell() {
  const { t } = useTranslation()
  const { profile } = useAuth()
  const { requestSignOut, signingOut, dialog } = useSignOut()
  const staff = isStaffRole(profile?.role)
  useRealtimeReports(!!profile)

  const nav: NavItem[] = staff
    ? [
        { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
        { to: '/reports', label: t('nav.reports'), icon: FileText },
        ...(profile?.role === 'admin'
          ? [
              { to: '/accounts', label: t('nav.accounts'), icon: Users },
              { to: '/agent', label: t('nav.agent'), icon: Sparkles },
            ]
          : []),
      ]
    : [{ to: '/reports', label: t('nav.reports'), icon: FileText }]

  const subtitle = profile?.organization?.name ?? t('common.programStaff')

  return (
    <div className="min-h-svh bg-background md:grid md:grid-cols-[232px_1fr]">
      <aside className="flex flex-col border-b border-sidebar-border bg-sidebar md:sticky md:top-0 md:h-svh md:border-r md:border-b-0">
        <div className="flex h-14 items-center justify-between gap-3 px-5 md:h-16">
          <JevaMark className="text-lg" />
          <div className="flex items-center gap-3 md:hidden">
            <span className="text-xs text-muted-foreground">{profile && t(`role.${profile.role}`)}</span>
            <LanguageSwitcher />
          </div>
        </div>

        <nav aria-label={t('nav.main')} className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  isActive && 'bg-sidebar-accent text-sidebar-accent-foreground',
                )
              }
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto hidden border-t border-sidebar-border p-3 md:block">
          <LanguageSwitcher className="mb-2 w-full" />
          <div className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5">
            <CurrentUserAvatar />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email}</p>
              <p className="truncate text-xs text-muted-foreground">
                {profile && t(`role.${profile.role}`)} · {subtitle}
              </p>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={signingOut} onClick={requestSignOut} aria-label={t('common.signOut')}>
                  <LogOut className="size-4" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('common.signOut')}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>

      <main className="min-w-0">
        <Outlet />
        <div className="flex justify-end px-5 pb-6 md:hidden">
          <Button variant="ghost" size="sm" disabled={signingOut} onClick={requestSignOut}>
            <LogOut className="size-4" aria-hidden /> {t('common.signOut')}
          </Button>
        </div>
      </main>
      {dialog}
    </div>
  )
}

/** Page header used by every screen: title, optional description and actions. */
export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header className="border-b border-border px-5 pt-6 pb-5 md:px-8 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-balance md:text-2xl">{title}</h1>
          {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  )
}
