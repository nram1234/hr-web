import { createBrowserRouter, Navigate, Outlet, useLocation, type RouteObject } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/AuthProvider'
import { redirectFor, ROUTES } from '@/lib/auth'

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
  if (signingIn) return <Outlet /> // LoginPage navigates itself once the sign-in is verified
  const to = redirectFor(session, pathname, passwordSetup)
  if (to && to !== pathname + search) return <Navigate to={to} replace />
  return <Outlet />
}

const page = (load: () => Promise<{ default: React.ComponentType }>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
})

export const routes: RouteObject[] = [
  {
    element: <Guard />,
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
      { path: `${ROUTES.me}/*`, ...page(() => import('@/features/me/pages/MeHomePage')) },
      { path: `${ROUTES.hr}/*`, ...page(() => import('@/features/hr/pages/HrHomePage')) },
      { path: `${ROUTES.sa}/*`, ...page(() => import('@/features/super_admin/pages/SaHomePage')) },
      { path: '*', element: null },
    ],
  },
]

export const createRouter = () => createBrowserRouter(routes)
