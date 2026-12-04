import type { ReactElement, ReactNode } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { act } from '@testing-library/react'
import { AuthContext } from '@/features/auth/AuthProvider'
import type { AppSession } from '@/lib/auth'
import { setPreferences, type Lang } from '@/lib/preferences'

export const hrSession: AppSession = {
  userId: 'u-hr',
  email: 'hr@test',
  tenantId: 't1',
  employeeId: 'e-hr',
  roles: ['employee', 'hr'],
  platformAdmin: false,
}
export const employeeSession: AppSession = { ...hrSession, userId: 'u-e', employeeId: 'e1', roles: ['employee'] }
export const saSession: AppSession = { ...hrSession, tenantId: null, employeeId: null, roles: [], platformAdmin: true }

export function setLang(lang: Lang) {
  act(() => setPreferences({ lang }))
}

/** Renders inside Query + Auth + a memory router. Seed query data with `queryData`: [key, data][] */
export function renderWithProviders(
  ui: ReactElement,
  {
    session = hrSession,
    path = '/',
    routes,
    queryData = [],
    signOut = async () => {},
  }: {
    session?: AppSession | null
    path?: string
    routes?: RouteObject[]
    queryData?: [readonly unknown[], unknown][]
    signOut?: () => Promise<void>
  } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  for (const [k, d] of queryData) qc.setQueryData(k, d)
  const router = createMemoryRouter(routes ?? [{ path: '*', element: ui }], { initialEntries: [path] })
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{
          ready: true,
          session,
          passwordSetup: false,
          signedOutReason: null,
          setPasswordSetup: () => {},
          signingIn: false,
          setSigningIn: () => {},
          signOut,
        }}
      >
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  return { qc, router, ...render(wrap(<RouterProvider router={router} />)) }
}
