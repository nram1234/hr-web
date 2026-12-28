import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import EmployeesPage from './EmployeesPage'
import { parseQuery, sanitizeSearch, toParams } from './api'
import { shiftLabel } from './format'

const morning = { name_ar: 'صباحي', name_en: 'Morning', start_time: '09:00:00', end_time: '17:00:00', flexible: false }
const E = (id: string, ar: string, en: string, over = {}) => ({
  id,
  employee_no: null,
  full_name_ar: ar,
  full_name_en: en,
  email: `${id}@niletech.test`,
  phone: null,
  job_title: null,
  work_type: 'office',
  status: 'active',
  avatar_path: null,
  department: { name_ar: 'الموبايل', name_en: 'Mobile' },
  manager_id: 'm1',
  shift: morning,
  ...over,
})
const rows = [
  E('e1', 'أحمد سمير', 'Ahmed Samir', { work_type: 'hybrid' }),
  E('e2', 'كريم مجدي', 'Karim Magdy'),
  E('e3', 'نور عادل', 'Nour Adel', { work_type: 'remote', manager_id: null }),
  E('m1', 'محمد علي', 'Mohamed Ali', { manager_id: null }),
  E('e4', 'يوسف عبدالله', 'Youssef A', { status: 'invited' }),
]

function setup(path = '/hr/employees', seed?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('employees', { data: rows, error: null, count: 61 })
  f.table('attendance_days', {
    data: [
      { employee_id: 'e1', status: 'present' },
      { employee_id: 'e2', status: 'late' },
    ],
    error: null,
  })
  f.table('devices', {
    data: [
      { employee_id: 'e1', model: 'iPhone 14', platform: 'ios', status: 'active' },
      { employee_id: 'e3', model: 'Galaxy', platform: 'android', status: 'pending' },
    ],
    error: null,
  })
  f.table('attendance_events', { data: [{ employee_id: 'e2' }], error: null })
  f.table('branches', { data: [{ id: 'b1', name_ar: 'المقر', name_en: 'HQ' }], error: null })
  f.table('departments', { data: [{ id: 'd1', name_ar: 'الموبايل', name_en: 'Mobile' }], error: null })
  seed?.(f)
  const r = renderWithProviders(<EmployeesPage />, {
    session: hrSession,
    path,
    routes: [
      { path: '/hr/employees', element: <EmployeesPage /> },
      { path: '/hr/employees/:id', element: <p>profile</p> },
    ],
  })
  return { f, ...r }
}
const empCalls = (f: FakeSupabase) => f.calls.filter((c) => c.table === 'employees')

beforeEach(() => setLang('ar'))

test('URL state round-trips and search is sanitized', () => {
  const q = parseQuery(
    new URLSearchParams('q=ah&type=remote&dept=d1&device=pending&page=2&size=50&sort=work_type&desc=1'),
  )
  expect(q).toMatchObject({
    q: 'ah',
    type: 'remote',
    dept: 'd1',
    devicePending: true,
    page: 2,
    size: 50,
    sort: 'work_type',
    desc: true,
  })
  expect(toParams(q).toString()).toBe('q=ah&type=remote&dept=d1&device=pending&page=2&size=50&sort=work_type&desc=1')
  expect(parseQuery(new URLSearchParams('type=boss&size=7&sort=salary'))).toMatchObject({
    type: null,
    size: 25,
    sort: 'full_name_ar',
  })
  expect(sanitizeSearch(' a,b(c)*%  ')).toBe('a b c')
  expect(shiftLabel(morning, 'ar')).toBe('صباحي 9–5')
  expect(shiftLabel({ ...morning, flexible: true, name_ar: 'مرن' }, 'ar')).toBe('مرن')
})

test('ar: rows with department, manager, type, shift, today (dot + word), device states, range', async () => {
  setup()
  await screen.findByRole('link', { name: /أحمد سمير/ })
  const table = screen.getByRole('table', { name: 'الموظفين' })
  const r1 = within(table)
    .getByRole('link', { name: /أحمد سمير/ })
    .closest('tr')!
  expect(r1).toHaveTextContent('الموبايل')
  expect(r1).toHaveTextContent('محمد علي')
  expect(r1).toHaveTextContent('هجين')
  expect(r1).toHaveTextContent('صباحي 9–5')
  expect(r1).toHaveTextContent('حاضر')
  expect(r1).toHaveTextContent('iPhone 14')
  const r2 = within(table)
    .getByRole('link', { name: /كريم مجدي/ })
    .closest('tr')!
  expect(r2).toHaveTextContent('متأخر')
  expect(r2).toHaveTextContent('محاولة Mock')
  const r3 = within(table)
    .getByRole('link', { name: /نور عادل/ })
    .closest('tr')!
  expect(r3).toHaveTextContent('طلب تغيير معلّق')
  expect(r3).toHaveTextContent('لسه مسجّلش')
  expect(
    within(table)
      .getByRole('link', { name: /يوسف عبدالله/ })
      .closest('tr')!,
  ).toHaveTextContent('مدعو')
  expect(screen.getByText(/عرض 1 – 25 من 61/)).toBeInTheDocument()
  expect(await screen.findByText('61 موظف · 1 فروع · 1 أقسام')).toBeInTheDocument()
})

test('filters, search (debounced, sanitized), sort and paging are server-side and in the URL', async () => {
  const { f, router } = setup()
  await screen.findAllByRole('link')
  await userEvent.click(screen.getByRole('radio', { name: 'عن بعد' }))
  await waitFor(() => expect(router.state.location.search).toBe('?type=remote'))
  await waitFor(() =>
    expect(empCalls(f).some((c) => c.op === 'eq' && c.args[0] === 'work_type' && c.args[1] === 'remote')).toBe(true),
  )
  await userEvent.type(screen.getByRole('searchbox', { name: 'بحث' }), 'نور,')
  await waitFor(() => expect(router.state.location.search).toContain('q=%D9%86%D9%88%D8%B1'))
  await waitFor(() =>
    expect(empCalls(f).some((c) => c.op === 'or' && String(c.args[0]).startsWith('full_name_ar.ilike.*نور*'))).toBe(
      true,
    ),
  )
  await userEvent.click(screen.getByRole('button', { name: 'النوع' }))
  await waitFor(() => expect(router.state.location.search).toContain('sort=work_type'))
  expect(empCalls(f).some((c) => c.op === 'order' && c.args[0] === 'work_type')).toBe(true)
  await userEvent.click(screen.getByRole('button', { name: /التالي|الصفحة التالية/ }))
  await waitFor(() => expect(router.state.location.search).toContain('page=1'))
  expect(empCalls(f).some((c) => c.op === 'range' && c.args[0] === 25 && c.args[1] === 49)).toBe(true)
})

test('device pending filter loads pending ids first', async () => {
  const { f } = setup('/hr/employees?device=pending')
  await screen.findAllByRole('link')
  await waitFor(() => expect(empCalls(f).some((c) => c.op === 'in' && c.args[0] === 'id')).toBe(true))
  expect(screen.getByRole('button', { name: 'طلب تغيير معلّق' })).toHaveAttribute('aria-pressed', 'true')
})

test('missing data filter: from the URL, the column is empty, top of the company is left out', async () => {
  const { f, router } = setup('/hr/employees?missing=manager', (f) =>
    f.rpc('company_roles', { data: [{ employee_id: 'x1', roles: ['executive'] }], error: null }),
  )
  await screen.findAllByRole('link')
  const select = screen.getByRole('combobox', { name: 'بيانات ناقصة' })
  expect(select).toHaveValue('manager')
  expect(empCalls(f).some((c) => c.op === 'is' && c.args[0] === 'manager_id' && c.args[1] === null)).toBe(true)
  expect(empCalls(f).find((c) => c.op === 'not')!.args).toEqual(['id', 'in', '(x1)'])
  await userEvent.selectOptions(select, 'account')
  await waitFor(() => expect(router.state.location.search).toBe('?missing=account'))
  await waitFor(() => expect(empCalls(f).some((c) => c.op === 'is' && c.args[0] === 'user_id')).toBe(true))
  await userEvent.selectOptions(select, '')
  await waitFor(() => expect(router.state.location.search).toBe(''))
  expect(parseQuery(new URLSearchParams('missing=salary')).missing).toBeNull()
})

test('people who left: own filter, end date in the list', async () => {
  const { f } = setup('/hr/employees?left=1')
  f.table('employees', {
    data: [E('e7', 'هالة فؤاد', 'Hala F', { status: 'terminated', ended_on: '2026-12-10' })],
    error: null,
    count: 1,
  })
  expect(await screen.findByText('انتهى التعاقد')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'اللي سابوا الشغل' })).toHaveAttribute('aria-pressed', 'true')
  expect(empCalls(f).some((c) => c.op === 'eq' && c.args[0] === 'status' && c.args[1] === 'terminated')).toBe(true)
  await userEvent.click(screen.getByRole('button', { name: 'اللي سابوا الشغل' }))
  await waitFor(() => expect(empCalls(f).at(-1)).toBeDefined())
  expect(empCalls(f).some((c) => c.op === 'neq' && c.args[1] === 'terminated')).toBe(true)
})

test('row click opens the profile; en copy', async () => {
  setLang('en')
  const { router } = setup()
  const table = await screen.findByRole('table', { name: 'Employees' })
  expect(await within(table).findByText('Ahmed Samir')).toBeInTheDocument()
  expect(within(table).getAllByText('Morning 9–5').length).toBeGreaterThan(0)
  await userEvent.click(within(table).getAllByText('Mobile', { selector: 'td' })[0]!)
  await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/hr\/employees\/e\d$/))
})
