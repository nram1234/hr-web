import { createBrowserRouter, Navigate, Outlet, useLocation, type RouteObject } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/AuthProvider'
import { redirectFor, ROUTES } from '@/lib/auth'
import { ComingSoon } from '@/components/ComingSoon'
import { Toaster } from '@/components/Toast'
import { EmployeeShell } from './layouts/EmployeeShell'
import { HrShell, SaShell } from './layouts/DashboardShell'
import { NotFound, RouteError } from './RouteError'

/** Mirrors RLS: sends each person to the area their claims allow (the database is the real boundary). */
function Guard() {
  const { ready, session, passwordSetup, signingIn } = useAuth()
  const { pathname, search } = useLocation()
  const { t } = useTranslation()
  if (!ready) {
    return (
      <div className="text-tx2 grid min-h-dvh place-items-center" role="status">
        {t('commonLoading')}
      </div>
    )
  }
  if (!signingIn) {
    const to = redirectFor(session, pathname, passwordSetup)
    if (to && to !== pathname + search) return <Navigate to={to} replace />
  }
  return (
    <>
      <Outlet />
      <Toaster />
    </>
  )
}

type Loader = () => Promise<{ default: React.ComponentType }>
const page = (load: Loader): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
})
const soon = (titleKey: string): Pick<RouteObject, 'element'> => ({ element: <ComingSoon titleKey={titleKey} /> })

/** Pages inside a shell: an error or an unknown address keeps the navigation on screen. */
const inShell = (pages: RouteObject[]): RouteObject[] => [
  { errorElement: <RouteError />, children: [...pages, { path: '*', element: <NotFound /> }] },
]

export const routes: RouteObject[] = [
  {
    element: <Guard />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: null },
      { path: ROUTES.login, ...page(() => import('@/features/auth/pages/LoginPage')) },
      {
        path: ROUTES.saLogin,
        lazy: async () => ({ Component: (await import('@/features/auth/pages/LoginPage')).SuperAdminLoginPage }),
      },
      { path: ROUTES.forgotPassword, ...page(() => import('@/features/auth/pages/ForgotPasswordPage')) },
      { path: ROUTES.setPassword, ...page(() => import('@/features/auth/pages/SetPasswordPage')) },
      { path: ROUTES.noAccess, ...page(() => import('@/features/auth/pages/NoAccessPage')) },
      {
        path: ROUTES.me,
        element: <EmployeeShell />,
        children: inShell([
          { index: true, ...page(() => import('@/features/me/checkin/CheckInPage')) },
          { path: 'attendance', ...page(() => import('@/features/me/attendance/MyAttendancePage')) },
          { path: 'leaves', ...page(() => import('@/features/me/leaves/MyLeavesPage')) },
          { path: 'timesheet', ...page(() => import('@/features/me/work/MyTimesheetPage')) },
          { path: 'evaluation', ...page(() => import('@/features/me/work/MyEvaluationPage')) },
          { path: 'payslips', ...page(() => import('@/features/me/work/MyPayslipsPage')) },
          { path: 'notifications', ...page(() => import('@/features/me/notifications/NotificationsPage')) },
          { path: 'account', ...page(() => import('@/features/account/AccountPage')) },
        ]),
      },
      {
        path: ROUTES.hr,
        element: <HrShell />,
        children: inShell([
          { index: true, ...page(() => import('@/features/overview/OverviewPage')) },
          { path: 'employees', ...page(() => import('@/features/employees/EmployeesPage')) },
          { path: 'employees/:id', ...page(() => import('@/features/employees/profile/EmployeeProfilePage')) },
          { path: 'attendance', ...page(() => import('@/features/attendance/LiveAttendancePage')) },
          { path: 'leaves', ...page(() => import('@/features/leaves/HrLeavesPage')) },
          { path: 'projects', ...page(() => import('@/features/projects/HrProjectsPage')) },
          { path: 'evaluations', ...page(() => import('@/features/evaluations/HrEvaluationsPage')) },
          { path: 'reports', ...page(() => import('@/features/reports/ReportsPage')) },
          { path: 'payroll', ...page(() => import('@/features/payroll/PayrollPage')) },
          { path: 'settings', ...page(() => import('@/features/settings/SettingsPage')) },
          { path: 'setup', ...page(() => import('@/features/setup/SetupPage')) },
          { path: 'account', ...page(() => import('@/features/account/AccountPage')) },
        ]),
      },
      {
        path: ROUTES.sa,
        element: <SaShell />,
        children: inShell([
          { index: true, ...page(() => import('@/features/super_admin/TenantsPage')) },
          { path: 'tenants/:id', ...page(() => import('@/features/super_admin/TenantDetailPage')) },
          { path: 'plans', ...soon('navPlans') },
          { path: 'account', ...page(() => import('@/features/account/AccountPage')) },
        ]),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

export const createRouter = () => createBrowserRouter(routes)
