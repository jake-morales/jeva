import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'

import { useAuth, isStaffRole } from '@/lib/auth'
import type { AppRole } from '@/lib/status'
import { AppShell } from '@/components/app-shell'
import { FullPageSpinner } from '@/components/full-page-spinner'
import LoginPage from '@/routes/login'
import ForgotPasswordPage from '@/routes/forgot-password'
import UpdatePasswordPage from '@/routes/update-password'
import ReportsPage from '@/routes/reports'
import NewReportPage from '@/routes/report-new'
import ReportDetailPage from '@/routes/report-detail'
import DashboardPage from '@/routes/dashboard'
import AccountsPage from '@/routes/accounts'
import AgentPage from '@/routes/agent'
import NoAccessPage from '@/routes/no-access'

function RequireAuth({ children, roles }: { children: ReactNode; roles?: AppRole[] }) {
  const { session, initializing, profile, profileLoading } = useAuth()
  const location = useLocation()

  if (initializing || profileLoading) return <FullPageSpinner />
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!profile) return <NoAccessPage />
  if (roles && !roles.includes(profile.role)) return <Navigate to="/" replace />
  return <>{children}</>
}

function HomeRedirect() {
  const { profile } = useAuth()
  return <Navigate to={isStaffRole(profile?.role) ? '/dashboard' : '/reports'} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/update-password" element={<UpdatePasswordPage />} />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<HomeRedirect />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route
          path="reports/new"
          element={
            <RequireAuth roles={['partner']}>
              <NewReportPage />
            </RequireAuth>
          }
        />
        <Route path="reports/:id" element={<ReportDetailPage />} />
        <Route
          path="dashboard"
          element={
            <RequireAuth roles={['staff', 'admin']}>
              <DashboardPage />
            </RequireAuth>
          }
        />
        <Route
          path="accounts"
          element={
            <RequireAuth roles={['admin']}>
              <AccountsPage />
            </RequireAuth>
          }
        />
        <Route
          path="agent/:conversationId?"
          element={
            <RequireAuth roles={['admin']}>
              <AgentPage />
            </RequireAuth>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
