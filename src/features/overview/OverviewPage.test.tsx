import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import i18n from '@/app/i18n'
import todayFixture from './__fixtures__/tenant_today.json'
import trendFixture from './__fixtures__/tenant_trend.json'
import type { TenantToday, TrendDay } from './api'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
vi.mock('recharts', async (orig) => {
  const m = await orig<typeof import('recharts')>()
  return {
    ...m,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 170 }}>{children}</div>
    ),
  }
})
import OverviewPage from './OverviewPage'
import { trendSummary, workingNow } from './api'
import { overviewRows } from './exportExcel'

const real = todayFixture as unknown as TenantToday
const trend = trendFixture as unknown as TrendDay[]
// A working-day variant of the real payload (the captured one fell on a weekend).
const weekday: TenantToday = {
  ...real,
  counts: { present: 9, late: 2, remote: 3, field: 1, leave: 1, absent: 1, not_yet: 2, holiday: 0, weekend: 0 },
  alerts: [
    ...real.alerts,
    {
      type: 'web_unusual',
      employee_id: 'e-w',
      full_name_ar: 'كريم حسن',
      full_name_en: 'Karim Hassan',
      at: real.alerts[0]?.at ?? null,
      count: 2,
    },
  ],
}

function setup(data: TenantToday, path = '/hr', session = hrSession, seed?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.rpc('tenant_today', { data, error: null })
  f.rpc('tenant_trend', { data: trend, error: null })
  f.table('branches', {
    data: data.by_branch.map((b) => ({ id: b.branch_id, name_ar: b.name_ar, name_en: b.name_en })),
    error: null,
  })
  f.table('departments', { data: [{ id: 'd1', name_ar: 'الموبايل', name_en: 'Mobile' }], error: null })
  seed?.(f)
  const r = renderWithProviders(<OverviewPage />, {
    session,
    path,
    routes: [{ path: '/hr', element: <OverviewPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('helpers: working now, trend summary, export rows from the real payload', () => {
  expect(workingNow(weekday.counts)).toBe(15)
  const s = trendSummary(trend)
  expect(s.days).toBe(trend.length)
  const rows = overviewRows(real, trend, i18n.t.bind(i18n), 'ar')
  expect(rows.status[0]).toEqual(['الحالة', 'العدد'])
  expect(rows.status.at(-1)).toEqual(['الإجمالي', real.total])
  expect(rows.branches).toHaveLength(real.by_branch.length + 1)
  expect(rows.trend).toHaveLength(trend.length + 1)
})

test('real tenant_today (weekend): hero, weekend line, branches, alerts, pending with the real numbers', async () => {
  setup(real)
  const hero = await screen.findByRole('region', { name: 'الحضور الآن' })
  expect(within(hero).getByText(`/ ${real.total}`, { exact: false })).toBeInTheDocument()
  expect(within(hero).getByText(`${real.counts.weekend} في عطلة أسبوعية النهارده`)).toBeInTheDocument()
  expect(screen.getByText(real.by_branch[0]!.name_ar, { selector: 'b' })).toBeInTheDocument()
  expect(screen.getByText('غياب متكرر')).toBeInTheDocument()
  expect(screen.getByText('إسلام فتحي غاب 3 أيام في آخر 10 أيام عمل.')).toBeInTheDocument()
  expect(screen.getByText('طلب تغيير جهاز')).toBeInTheDocument()
  const leaves = screen.getByRole('link', { name: /طلبات إجازة/ })
  // `leaves` already includes leaves_waiting_hr
  expect(leaves).toHaveTextContent(new RegExp(`(^|\\D)${real.pending.leaves}(\\D|$)`))
  expect(screen.getByRole('link', { name: /أجهزة مستنية موافقة/ })).toBeInTheDocument()
  expect(await screen.findByText(/في آخر \d+ يوم عمل: متوسط/)).toBeInTheDocument()
})

test('weekday: status legend dot + word with counts, web_unusual alert', async () => {
  setup(weekday)
  const hero = await screen.findByRole('region', { name: 'الحضور الآن' })
  expect(within(hero).getByText('15')).toBeInTheDocument()
  const late = within(hero).getByText('متأخر').closest('li')!
  expect(late).toHaveTextContent('2')
  expect(screen.getByText('تسجيل ويب غير معتاد')).toBeInTheDocument()
  expect(screen.getByText(/كريم حسن: 2 محاولات تسجيل من الويب/)).toBeInTheDocument()
})

test('filters live in the URL and are sent to both RPCs', async () => {
  const { f, router } = setup(weekday)
  await screen.findByRole('region', { name: 'الحضور الآن' })
  await waitFor(() => expect(screen.getByRole('option', { name: 'الموبايل' })).toBeInTheDocument())
  await userEvent.selectOptions(screen.getByLabelText('كل الأقسام'), 'd1')
  expect(router.state.location.search).toBe('?department=d1')
  await waitFor(() =>
    expect(f.calls.filter((c) => c.rpc === 'tenant_today').at(-1)!.args[0]).toEqual({
      p_branch: null,
      p_department: 'd1',
    }),
  )
  expect(f.calls.filter((c) => c.rpc === 'tenant_trend').at(-1)!.args[0]).toEqual({
    p_days: 14,
    p_branch: null,
    p_department: 'd1',
  })
})

test('filters from the URL on first load; en copy', async () => {
  setLang('en')
  const b = real.by_branch[0]!.branch_id
  const { f } = setup(weekday, `/hr?branch=${b}`)
  expect(
    await screen
      .findByRole('heading', { name: "Today's board" })
      .catch(() => screen.findByRole('heading', { level: 1 })),
  ).toBeInTheDocument()
  expect(f.calls.find((c) => c.rpc === 'tenant_today')!.args[0]).toEqual({ p_branch: b, p_department: null })
  expect(await screen.findByRole('region', { name: 'Attendance now' })).toBeInTheDocument()
  expect(screen.getByText('Unusual web check-in')).toBeInTheDocument()
})

test('missing-data card: for HR, not for an executive', async () => {
  const seed = (f: FakeSupabase) => {
    const c = (count: number) => ({ data: null, error: null, count })
    f.rpc('company_roles', { data: [], error: null })
    f.table('employees', c(4))
    f.table('leave_types', c(8))
    for (const t of ['leave_requests', 'regularization_requests', 'attendance_events']) f.table(t, c(0))
  }
  const hr = setup(weekday, '/hr', hrSession, seed)
  expect(await screen.findByRole('link', { name: /موظفين من غير نوع/ })).toHaveTextContent('4')
  hr.unmount()
  const ex = setup(weekday, '/hr', { ...hrSession, roles: ['employee', 'executive'] }, seed)
  await screen.findByRole('region', { name: 'الحضور الآن' })
  expect(ex.f.calls.some((c) => c.rpc === 'company_roles' || c.table === 'leave_types')).toBe(false)
})
