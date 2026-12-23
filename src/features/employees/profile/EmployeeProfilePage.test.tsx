import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import { qk } from '@/lib/queryClient'
import { localDateKey } from '@/lib/format'
import type { AppSession } from '@/lib/auth'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import EmployeeProfilePage from './EmployeeProfilePage'
import { changedFields } from './moreApi'

const today = localDateKey(new Date(), 'Africa/Cairo')
const d = (n: number) => {
  const x = new Date(`${today}T12:00:00Z`)
  x.setUTCDate(x.getUTCDate() - n)
  return x.toISOString().slice(0, 10)
}
const emp = {
  id: 'e1',
  user_id: 'u1',
  employee_no: 'EMP-0142',
  full_name_ar: 'أحمد سمير',
  full_name_en: 'Ahmed Samir',
  email: 'ahmed@niletech.test',
  phone: null,
  job_title: 'Flutter Developer',
  work_type: 'hybrid',
  hybrid_schedule: { sun: 'office', mon: 'remote', tue: 'office', wed: 'remote', thu: 'remote' },
  hired_at: '2024-03-14',
  status: 'active',
  department: { name_ar: 'الموبايل', name_en: 'Mobile' },
  manager_id: 'm1',
  shift: { name_ar: 'صباحي', name_en: 'Morning', start_time: '09:00:00', end_time: '17:00:00', flexible: false },
}
const day = (date: string, status: string, first_in: string | null, last_out: string | null) => ({
  work_date: date,
  status,
  first_in,
  last_out,
  worked_minutes: 480,
  late_minutes: status === 'late' ? 21 : 0,
  overtime_minutes: 0,
  needs_regularization: false,
  auto_closed: false,
})
const days = [
  day(today, 'present', `${today}T06:42:00Z`, null),
  day(d(1), 'remote', `${d(1)}T06:58:00Z`, `${d(1)}T15:05:00Z`),
  day(d(2), 'present', `${d(2)}T06:50:00Z`, null),
]
const events = [
  {
    work_date: today,
    kind: 'in',
    server_time: `${today}T06:42:00Z`,
    site_id: 's1',
    distance_m: 42,
    method: 'gps',
    channel: 'mobile',
  },
  {
    work_date: d(1),
    kind: 'in',
    server_time: `${d(1)}T06:58:00Z`,
    site_id: null,
    distance_m: null,
    method: 'gps',
    channel: 'web',
  },
  {
    work_date: d(2),
    kind: 'in',
    server_time: `${d(2)}T06:50:00Z`,
    site_id: 's1',
    distance_m: 38,
    method: 'wifi',
    channel: 'mobile',
  },
]

function setup(session: AppSession = hrSession, path = '/hr/employees/e1') {
  const f = createFakeSupabase()
  fake.current = f
  const mgr = { data: { id: 'm1', full_name_ar: 'محمد علي', full_name_en: 'Mohamed Ali' }, error: null }
  // employee then manager, repeated for refetches after mutations
  f.table('employees', ...Array.from({ length: 5 }, () => [{ data: emp, error: null }, mgr]).flat(), {
    data: emp,
    error: null,
  })
  f.table('attendance_days', { data: days, error: null })
  f.table('attendance_events', { data: events, error: null })
  f.table('site_list', { data: [{ id: 's1', name_ar: 'المقر', name_en: 'HQ' }], error: null })
  f.table('leave_balances', {
    data: [{ leave_type_id: 'lt1', available: 14, entitled: 21, carried: 0, adjusted: 0, pending: 0, used: 7 }],
    error: null,
  })
  f.table('leave_types', {
    data: [{ id: 'lt1', code: 'annual', name_ar: 'سنوية', name_en: 'Annual', tracks_balance: true }],
    error: null,
  })
  f.table('leave_requests', {
    data: [
      {
        id: 'r1',
        leave_type_id: 'lt1',
        start_date: d(30),
        end_date: d(29),
        working_days: 2,
        half_day: false,
        status: 'approved',
        decision_note: null,
      },
    ],
    error: null,
  })
  f.table('devices', {
    data: [
      {
        id: 'dv1',
        platform: 'ios',
        model: 'iPhone 14',
        os_version: '17.5',
        status: 'active',
        requested_at: null,
        approved_at: null,
      },
      {
        id: 'dv2',
        platform: 'android',
        model: 'Samsung A54',
        os_version: '14',
        status: 'pending',
        requested_at: null,
        approved_at: null,
      },
    ],
    error: null,
  })
  f.table('timesheet_entries', { data: [{ minutes: 600 }, { minutes: 300 }], error: null })
  const r = renderWithProviders(<EmployeeProfilePage />, {
    session,
    path,
    routes: [{ path: '/hr/employees/:id', element: <EmployeeProfilePage /> }],
    queryData: [[qk('t1', 'me', session.userId), { tenant: { timezone: 'Africa/Cairo', weekendDays: [5, 6] } }]],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('audit diff lists changed fields only', () => {
  expect(
    changedFields({
      id: 1,
      action: 'update',
      entity: 'employees',
      before: { a: 1, b: 2, updated_at: 'x' },
      after: { a: 1, b: 3, updated_at: 'y' },
      at: '',
      actor_user_id: null,
    }),
  ).toEqual(['b'])
})

test('header: name, live status + first-in, meta line (job · dept, manager, hybrid office days, shift, hired), employee no', async () => {
  setup()
  expect(await screen.findByRole('heading', { name: 'أحمد سمير', level: 1 })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'مسار التنقل' })).toHaveTextContent('الموظفين / أحمد سمير')
  expect(screen.getAllByText('حاضر')[0]).toBeInTheDocument()
  expect(screen.getByText('Flutter Developer · الموبايل')).toBeInTheDocument()
  expect(screen.getByText('المدير: محمد علي')).toBeInTheDocument()
  expect(screen.getByText(/^هجين: مكتب الأحد، الثلاثاء$/)).toBeInTheDocument()
  expect(screen.getByText('صباحي 9–5')).toBeInTheDocument()
  expect(screen.getByText(/^معيّن من/)).toBeInTheDocument()
  expect(screen.getByText('EMP-0142')).toBeInTheDocument()
})

test('attendance tab (default): log with place · distance, method + channel badge, missing out, home, privacy note, stats', async () => {
  setup()
  const tab = await screen.findByRole('tab', { name: 'الحضور' })
  expect(tab).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText('الإحداثيات بتتمسح بعد 90 يوم · ظاهرة للمدير والـ HR بس')).toBeInTheDocument()
  const table = screen.getByRole('table', { name: 'آخر تسجيلات الحضور' })
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows[0]).toHaveTextContent('المقر · 42 م')
  expect(rows[0]).toHaveTextContent('GPS')
  expect(within(rows[1]!).getByText('ويب')).toBeInTheDocument()
  expect(rows[1]).toHaveTextContent('البيت · بدون دائرة')
  expect(rows[2]).toHaveTextContent('مفيش')
  expect(rows[2]).toHaveTextContent('ناقص')
  expect(rows[2]).toHaveTextContent('Wi-Fi')
  expect(screen.getByText('ساعات المشاريع').nextSibling).toHaveTextContent('15')
})

test('tabs in the URL: leaves tab shows balances and requests', async () => {
  const { router } = setup()
  await userEvent.click(await screen.findByRole('tab', { name: 'الإجازات' }))
  expect(router.state.location.search).toBe('?tab=leaves')
  expect(await screen.findByText('اتوافق عليها')).toBeInTheDocument()
  expect(screen.getAllByText('سنوية').length).toBeGreaterThan(0)
})

test('device actions: approve pending device (note optional) and reset binding call the audited RPCs', async () => {
  const { f } = setup()
  f.rpc('approve_device_change', { data: {}, error: null })
  f.rpc('reset_device_binding', { data: 1, error: null })
  await userEvent.click(await screen.findByRole('button', { name: 'الموافقة على الجهاز الجديد' }))
  let dlg = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'))
  expect(dlg).toHaveTextContent('Samsung A54 · 14')
  await userEvent.click(within(dlg).getByRole('button', { name: /تأكيد|الموافقة/ }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'approve_device_change')?.args[0]).toEqual({
      p_device: 'dv2',
      p_approve: true,
      p_note: null,
    }),
  )
  await userEvent.click(screen.getByRole('button', { name: 'إعادة ربط الجهاز' }))
  dlg = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'))
  expect(dlg).toHaveTextContent('الجهاز الحالي هيتلغى')
  await userEvent.click(within(dlg).getByRole('button', { name: /تأكيد|إعادة ربط/ }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'reset_device_binding')?.args[0]).toEqual({ p_employee: 'e1' }),
  )
})

test('read-only executive: no edit or device actions; en copy', async () => {
  setLang('en')
  setup({ ...hrSession, roles: ['executive'] })
  expect(await screen.findByRole('heading', { name: 'Ahmed Samir', level: 1 })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Reset device/i })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Recent check-ins' })).toBeInTheDocument()
})

test('projects, evaluations and audit tabs', async () => {
  const { f } = setup()
  f.table('project_members', {
    data: [
      {
        project_id: 'p1',
        role: 'Flutter Developer',
        joined_on: '2026-09-01',
        left_on: null,
        project: { name: 'تطبيق «رُكن»', status: 'active' },
      },
    ],
    error: null,
  })
  f.table('timesheet_entries', { data: [{ project_id: 'p1', minutes: 12600 }], error: null })
  f.table('evaluation_results', {
    data: [
      {
        final_total: 87.4,
        band: 'B',
        breakdown: { projects: 90, kpis: 85 },
        manager_note: 'شغل ممتاز',
        published_at: '2026-10-01',
        cycle: { name: 'Q3 2026', period_start: '2026-07-01' },
      },
    ],
    error: null,
  })
  f.table('audit_log', {
    data: [
      {
        id: 1,
        action: 'update',
        entity: 'employees',
        before: { work_type: 'office' },
        after: { work_type: 'hybrid' },
        at: '2026-12-01T10:00:00Z',
        actor_user_id: 'u',
      },
    ],
    error: null,
  })
  await userEvent.click(await screen.findByRole('tab', { name: 'المشاريع' }))
  expect(await screen.findByText('تطبيق «رُكن»')).toBeInTheDocument()
  expect(screen.getByText('210 س')).toBeInTheDocument()
  expect(screen.getByText('جاري')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('tab', { name: 'التقييمات' }))
  expect(await screen.findByText('87')).toBeInTheDocument()
  expect(screen.getByText(/المشاريع 90 · المؤشرات 85/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('tab', { name: 'سجل التدقيق' }))
  expect(await screen.findByText('work_type')).toBeInTheDocument()
})

test('unknown or malformed id in the address → "not found" with a way back, not a connection error', async () => {
  for (const code of ['PGRST116', '22P02']) {
    const f = createFakeSupabase()
    fake.current = f
    f.table('employees', { data: null, error: { code, message: 'x' } })
    const r = renderWithProviders(<EmployeeProfilePage />, { session: hrSession })
    expect(await screen.findByText('الموظف ده مش موجود')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'الموظفين' })).toHaveAttribute('href', '/hr/employees')
    r.unmount()
  }
})
