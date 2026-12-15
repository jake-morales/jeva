import { NavLink, Outlet } from 'react-router-dom'
import { FileText, LayoutDashboard, LogOut, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useAuth, isStaffRole } from '@/lib/auth'
import { useRealtimeReports } from '@/lib/queries'
import { ROLE_LABEL } from '@/lib/status'
import { cn } from '@/lib/utils'
import { JevaMark } from '@/components/jeva-mark'
import { CurrentUserAvatar } from '@/components/current-user-avatar'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export function AppShell() {
  const { profile, signOut } = useAuth()
  const staff = isStaffRole(profile?.role)
  useRealtimeReports(!!profile)

  const nav: NavItem[] = staff
    ? [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/reports', label: 'Reports', icon: FileText },
        ...(profile?.role === 'admin' ? [{ to: '/accounts', label: 'Accounts', icon: Users }] : []),
      ]
    : [{ to: '/reports', label: 'Reports', icon: FileText }]

  const subtitle = profile?.organization?.name ?? 'Program staff'

  return (
    <div className="min-h-svh bg-background md:grid md:grid-cols-[232px_1fr]">
      <aside className="flex flex-col border-b border-sidebar-border bg-sidebar md:sticky md:top-0 md:h-svh md:border-r md:border-b-0">
        <div className="flex h-14 items-center justify-between gap-3 px-5 md:h-16">
          <JevaMark className="text-lg" />
          <span className="text-xs text-muted-foreground md:hidden">{profile && ROLE_LABEL[profile.role]}</span>
        </div>

        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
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
          <div className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5">
            <CurrentUserAvatar />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email}</p>
              <p className="truncate text-xs text-muted-foreground">
                {profile && ROLE_LABEL[profile.role]} · {subtitle}
              </p>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="size-8 shrink-0" onClick={signOut} aria-label="Sign out">
                  <LogOut className="size-4" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sign out</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>

      <main className="min-w-0">
        <Outlet />
        <div className="flex justify-end px-5 pb-6 md:hidden">
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut className="size-4" aria-hidden /> Sign out
          </Button>
        </div>
      </main>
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
