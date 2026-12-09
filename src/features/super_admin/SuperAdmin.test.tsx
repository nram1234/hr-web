import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, saSession, setLang } from '@/test/utils'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import TenantsPage from './TenantsPage'
import TenantDetailPage from './TenantDetailPage'
import { toast } from '@/components/Toast'
import { createTenantArgs, overdueDays, seatUse } from './api'

const ROW = (o: Record<string, unknown>) => ({
  id: 't1',
  name: 'نايل تك',
  name_en: 'Nile Tech',
  code: 'NILE-TECH',
  country: 'EG',
  status: 'active',
  plan_code: 'business',
  plan_name_ar: 'Business',
  plan_name_en: 'Business',
  seats: 200,
  employees_used: 168,
  subscription_status: 'active',
  current_period_end: '2027-01-01T00:00:00Z',
  trial_ends_at: null,
  created_at: '2026-12-01T00:00:00Z',
  ...o,
})
const LIST = {
  kpis: { active: 4, active_new_this_month: 2, trial: 1, trial_ending_this_week: 1, employees_total: 23, past_due: 1 },
  rows: [
    ROW({}),
    ROW({ id: 't2', name: 'رُكن ماركت', code: 'ROKN-MKT', status: 'past_due', seats: 50, employees_used: 49 }),
    ROW({
      id: 't3',
      name: 'عيادات الشفاء',
      code: 'SHIFAA',
      country: 'AE',
      status: 'trial',
      trial_ends_at: '2026-12-14T00:00:00Z',
    }),
  ],
}
const PLANS = [
  { id: 'p1', code: 'starter', name_ar: 'Starter', name_en: 'Starter', max_employees: 20, sort_order: 1 },
  { id: 'p2', code: 'business', name_ar: 'Business', name_en: 'Business', max_employees: 200, sort_order: 3 },
]
const DETAIL = {
  tenant: {
    id: 't1',
    name: 'نايل تك',
    name_en: 'Nile Tech',
    code: 'NILE-TECH',
    country: 'EG',
    status: 'active',
    timezone: 'Africa/Cairo',
    default_locale: 'ar',
    trial_ends_at: null,
    created_at: '2026-12-01T00:00:00Z',
  },
  plan: PLANS[1],
  subscription: {
    seats: 200,
    status: 'active',
    current_period_start: '2026-12-01T00:00:00Z',
    current_period_end: '2027-01-01T00:00:00Z',
    provider: 'manual',
  },
  usage: [],
  counts: { employees: 19, branches: 3, sites: 7, check_ins_7d: 42 },
  invoices: [],
  support_grants: [],
}

beforeEach(() => {
  setLang('ar')
  fake.current = createFakeSupabase()
  fake.current.rpc('sa_list_tenants', { data: LIST, error: null })
  fake.current.rpc('sa_tenant_detail', { data: DETAIL, error: null })
  fake.current.table('plans', { data: PLANS, error: null })
})
const rpcCalls = (name: string) => fake.current!.calls.filter((c) => c.rpc === name).map((c) => c.args[0])

describe('Super Admin · companies', () => {
  it('lists companies with KPIs, seats, status and renewal — no employee data', async () => {
    renderWithProviders(<TenantsPage />, { session: saSession, path: '/sa' })
    await screen.findByText('نايل تك')
    const table = screen.getByRole('table', { name: 'الشركات' })
    expect(within(table).getAllByText('168 من 200').length).toBeGreaterThan(0)
    expect(within(table).getByText('متأخر في الدفع')).toBeInTheDocument()
    expect(within(table).getByText(/التجربة بتخلص/)).toBeInTheDocument()
    expect(screen.getByText('شركات نشطة')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('إذن مكتوب')
    expect(fake.current!.calls.some((c) => c.table === 'employees')).toBe(false)
  })

  it('filters by status and search on the server', async () => {
    renderWithProviders(<TenantsPage />, { session: saSession, path: '/sa' })
    await screen.findByRole('table', { name: 'الشركات' })
    await userEvent.click(screen.getByRole('radio', { name: 'تجربة' }))
    await waitFor(() => expect(rpcCalls('sa_list_tenants')).toContainEqual({ p_search: undefined, p_status: 'trial' }))
    await userEvent.type(screen.getByRole('searchbox'), 'nile')
    await waitFor(() => expect(rpcCalls('sa_list_tenants')).toContainEqual({ p_search: 'nile', p_status: 'trial' }))
  })

  it('creates a company; refuses a bad code first; tells when the invite could not be sent', async () => {
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 0)
    fake.current!.rpc('sa_create_tenant', {
      data: { tenant_id: 't9', code: 'NEW-CO', admin_employee_id: 'e9' },
      error: null,
    })
    const { router } = renderWithProviders(<TenantsPage />, {
      session: saSession,
      path: '/sa',
      routes: [
        { path: '/sa', element: <TenantsPage /> },
        { path: '/sa/tenants/:id', element: <p>detail</p> },
      ],
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'إضافة شركة' }))
    const dlg = await screen.findByRole('dialog', { name: 'شركة جديدة' })
    await user.type(within(dlg).getByLabelText('اسم الشركة'), 'شركة جديدة')
    await user.type(within(dlg).getByLabelText('كود الشركة'), '-bad')
    await user.type(within(dlg).getByLabelText('اسم مسؤول الشركة'), 'منى علي')
    await user.type(within(dlg).getByLabelText('إيميل مسؤول الشركة'), 'mona@new.test')
    await user.click(within(dlg).getByRole('button', { name: 'إضافة شركة' }))
    expect(await within(dlg).findByText(/من 2 لـ 32 حرف/)).toBeInTheDocument()
    expect(rpcCalls('sa_create_tenant')).toHaveLength(0)

    await user.clear(within(dlg).getByLabelText('كود الشركة'))
    await user.type(within(dlg).getByLabelText('كود الشركة'), 'new-co')
    await user.click(within(dlg).getByRole('button', { name: 'إضافة شركة' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/sa/tenants/t9'))
    expect(rpcCalls('sa_create_tenant')[0]).toMatchObject({
      p_code: 'NEW-CO',
      p_country: 'EG',
      p_timezone: 'Africa/Cairo',
      p_plan_code: 'starter',
      p_admin_email: 'mona@new.test',
      p_trial_days: 14,
    })
    expect(fake.current!.client.functions.invoke).toHaveBeenCalledWith('invite-employees', {
      body: expect.objectContaining({ employee_ids: ['e9'], tenant_admin: true }),
    })
    // The fake returns no invited rows → the SA is told the invite didn't go out.
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/الدعوة ماتبعتتش/))
  })
})

describe('Super Admin · company detail', () => {
  const render = () =>
    renderWithProviders(<TenantDetailPage />, {
      session: saSession,
      path: '/sa/tenants/t1',
      routes: [{ path: '/sa/tenants/:id', element: <TenantDetailPage /> }],
    })

  it('shows counts, subscription and the no-support-access note', async () => {
    render()
    expect(await screen.findByRole('heading', { level: 1, name: /نايل تك/ })).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
    expect(screen.getByText('19 من 200')).toBeInTheDocument()
    expect(screen.getByText(/بيانات الموظفين مش ظاهرة/)).toBeInTheDocument()
  })

  it('suspends only with a reason', async () => {
    render()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'إيقاف الشركة' }))
    const dlg = await screen.findByRole('dialog')
    const confirm = within(dlg).getByRole('button', { name: 'إيقاف الشركة' })
    expect(confirm).toBeDisabled()
    await user.type(within(dlg).getByRole('textbox'), 'متأخر في الدفع 30 يوم')
    await user.click(confirm)
    await waitFor(() =>
      expect(rpcCalls('sa_set_tenant_status')).toContainEqual({
        p_tenant: 't1',
        p_status: 'suspended',
        p_reason: 'متأخر في الدفع 30 يوم',
      }),
    )
  })

  it('changes plan within the plan limit', async () => {
    render()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'تغيير الباقة' }))
    const dlg = await screen.findByRole('dialog', { name: 'تغيير الباقة' })
    await waitFor(() => expect(within(dlg).getByLabelText('الباقة')).toBeEnabled())
    await user.selectOptions(within(dlg).getByLabelText('الباقة'), 'starter')
    const seats = within(dlg).getByLabelText('المقاعد')
    await user.clear(seats)
    await user.type(seats, '25')
    await user.click(within(dlg).getByRole('button', { name: 'تغيير الباقة' }))
    expect(await within(dlg).findAllByText(/لحد 20/)).not.toHaveLength(0)
    expect(rpcCalls('sa_change_plan')).toHaveLength(0)
    await user.clear(seats)
    await user.type(seats, '20')
    await user.click(within(dlg).getByRole('button', { name: 'تغيير الباقة' }))
    await waitFor(() =>
      expect(rpcCalls('sa_change_plan')).toContainEqual({ p_tenant: 't1', p_plan_code: 'starter', p_seats: 20 }),
    )
  })
})

describe('Super Admin · helpers', () => {
  it('builds create args with country timezone and normalised code/email', () => {
    expect(
      createTenantArgs({
        name: ' ريادة ',
        name_en: '',
        code: ' riyada ',
        country: 'SA',
        plan: 'growth',
        seats: null,
        trial_days: 7,
        admin_name: 'فهد',
        admin_email: ' Fahad@Riyada.TEST ',
      }),
    ).toMatchObject({
      p_name: 'ريادة',
      p_name_en: undefined,
      p_code: 'RIYADA',
      p_timezone: 'Asia/Riyadh',
      p_seats: undefined,
      p_admin_email: 'fahad@riyada.test',
      p_weekend_days: [5, 6],
    })
  })
  it('seat bar and overdue days', () => {
    expect(seatUse(48, 50)).toEqual({ pct: 96, full: true })
    expect(seatUse(10, null)).toEqual({ pct: 0, full: false })
    expect(overdueDays('2026-12-01T00:00:00Z', Date.parse('2026-12-07T12:00:00Z'))).toBe(6)
    expect(overdueDays(null)).toBe(0)
  })
})
