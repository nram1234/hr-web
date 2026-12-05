import { screen, waitFor, within, act } from '@testing-library/react'
import { renderHook } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, employeeSession, setLang } from '@/test/utils'
import { AuthContext } from '@/features/auth/AuthProvider'
import { localDateKey } from '@/lib/format'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import NotificationsPage from './NotificationsPage'
import { groupOf, useUnreadCount, webRoute } from './api'

const now = new Date()
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString()
const N = (id: string, created_at: string, over = {}) => ({
  id,
  type: 'missing_checkout',
  title_ar: 'نسيت تسجّل انصراف',
  title_en: 'You forgot to check out',
  body_ar: 'مفيش انصراف مسجّل امبارح. ابعت طلب تصحيح.',
  body_en: 'No check-out was recorded. Send a correction request.',
  data: { route: '/attendance' },
  read_at: null,
  created_at,
  ...over,
})
const items = [
  N('n1', now.toISOString()),
  N('n2', daysAgo(2), {
    type: 'leave_decided',
    title_ar: 'اتوافق على إجازتك',
    title_en: 'Your leave was approved',
    body_ar: null,
    body_en: null,
    data: { route: '/leaves' },
    read_at: daysAgo(1),
  }),
  N('n3', daysAgo(20), { title_ar: 'إشعار قديم', title_en: 'Old one', data: {}, read_at: daysAgo(19) }),
]

function setup() {
  const f = createFakeSupabase()
  fake.current = f
  f.table('notifications', { data: items, error: null })
  const r = renderWithProviders(<NotificationsPage />, {
    session: employeeSession,
    path: '/me/notifications',
    routes: [
      { path: '/me/notifications', element: <NotificationsPage /> },
      { path: '/me/attendance', element: <p>attendance page</p> },
    ],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('route mapping and grouping', () => {
  expect(webRoute({ data: { route: '/attendance' } })).toBe('/me/attendance')
  expect(webRoute({ data: { route: '/leaves?id=1' } })).toBe('/me/leaves')
  expect(webRoute({ data: { route: '/approvals' } })).toBeNull()
  expect(webRoute({ data: null })).toBeNull()
  const today = localDateKey(now, 'Africa/Cairo')
  expect(groupOf(now.toISOString(), today, 'Africa/Cairo')).toBe('today')
  expect(groupOf(daysAgo(3), today, 'Africa/Cairo')).toBe('week')
  expect(groupOf(daysAgo(10), today, 'Africa/Cairo')).toBe('older')
})

test('ar: groups, unread dot, open marks read and deep-links', async () => {
  const { f, router } = setup()
  expect(await screen.findByRole('heading', { name: 'النهارده' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'الأسبوع ده' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'أقدم' })).toBeInTheDocument()
  expect(screen.getAllByRole('img', { name: 'مش مقروء' })).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: /نسيت تسجّل انصراف/ }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/me/attendance'))
  const upd = f.calls.filter((c) => c.table === 'notifications' && (c.op === 'update' || c.op === 'in'))
  expect(upd.map((c) => c.op)).toEqual(['update', 'in'])
  expect(upd[1]!.args).toEqual(['id', ['n1']])
})

test('read all updates every unread row', async () => {
  const { f } = setup()
  await userEvent.click(await screen.findByRole('button', { name: 'قراءة الكل' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'notifications' && c.op === 'update')).toBe(true))
  expect(f.calls.some((c) => c.table === 'notifications' && c.op === 'in')).toBe(false)
})

test('en copy', async () => {
  setLang('en')
  setup()
  const today = await screen.findByRole('region', { name: 'Today' })
  expect(within(today).getByText('You forgot to check out')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Mark all read' })).toBeEnabled()
})

test('unread badge: count query, Realtime on own rows, refetch on change, channel disposed on unmount', async () => {
  const f = createFakeSupabase()
  fake.current = f
  f.table('notifications', { data: null, error: null, count: 3 }, { data: null, error: null, count: 4 })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{
          ready: true,
          session: employeeSession,
          passwordSetup: false,
          signedOutReason: null,
          setPasswordSetup: () => {},
          signingIn: false,
          setSigningIn: () => {},
          signOut: async () => {},
        }}
      >
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  const { result, unmount } = renderHook(() => useUnreadCount(), { wrapper })
  await waitFor(() => expect(result.current).toBe(3))
  expect(f.client.channel).toHaveBeenCalledWith(`notifications:${employeeSession.userId}`)
  const [, filter, handler] = f.channel.on.mock.calls[0] as unknown as [string, Record<string, string>, () => void]
  expect(filter).toMatchObject({ table: 'notifications', filter: `user_id=eq.${employeeSession.userId}` })
  act(() => handler())
  await waitFor(() => expect(result.current).toBe(4))
  unmount()
  expect(f.client.removeChannel).toHaveBeenCalledWith(f.channel)
})
