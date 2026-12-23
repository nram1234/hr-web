import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import { localDateKey } from '@/lib/format'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import HrLeavesPage from './HrLeavesPage'
import { conflictsFor, leaveCounts, type QueueRequest } from './api'

const today = localDateKey(new Date(), 'Africa/Cairo')
const month = today.slice(0, 7)
const year = Number(today.slice(0, 4))
const d = (day: number) => `${month}-${String(day).padStart(2, '0')}`

const REQUESTS: QueueRequest[] = [
  {
    id: 'q1',
    employee_id: 'e1',
    leave_type_id: 'annual',
    start_date: d(13),
    end_date: d(15),
    half_day: false,
    working_days: 3,
    reason: null,
    attachment_path: null,
    status: 'pending_hr',
    created_at: `${d(1)}T08:00:00Z`,
  },
  {
    id: 'q2',
    employee_id: 'e2',
    leave_type_id: 'sick',
    start_date: d(2),
    end_date: d(2),
    half_day: false,
    working_days: 1,
    reason: 'تقرير طبي',
    attachment_path: 't/e2/leave-x.pdf',
    status: 'pending_hr',
    created_at: `${d(1)}T09:00:00Z`,
  },
  {
    id: 'q3',
    employee_id: 'e3',
    leave_type_id: 'annual',
    start_date: d(20),
    end_date: d(23),
    half_day: false,
    working_days: 4,
    reason: 'سفر',
    attachment_path: null,
    status: 'pending_manager',
    created_at: `${d(1)}T10:00:00Z`,
  },
]
const CALENDAR = [
  ...REQUESTS.map((r) => ({ ...r, department_id: r.employee_id === 'e2' ? 'd2' : 'd1' })),
  // Sara (same department as Ahmed) is approved on the 14th
  {
    id: 'c1',
    employee_id: 'e4',
    leave_type_id: 'annual',
    start_date: d(14),
    end_date: d(14),
    status: 'approved',
    department_id: 'd1',
  },
  {
    id: 'c2',
    employee_id: 'e5',
    leave_type_id: 'annual',
    start_date: today,
    end_date: today,
    status: 'approved',
    department_id: 'd2',
  },
]
const PEOPLE = [
  { id: 'e1', full_name_ar: 'أحمد سمير', full_name_en: 'Ahmed Samir', department_id: 'd1' },
  { id: 'e2', full_name_ar: 'هدى نبيل', full_name_en: 'Hoda Nabil', department_id: 'd2' },
  { id: 'e3', full_name_ar: 'شريف عماد', full_name_en: 'Sherif Emad', department_id: 'd1' },
  { id: 'e4', full_name_ar: 'سارة محمود', full_name_en: 'Sara Mahmoud', department_id: 'd1' },
  { id: 'e5', full_name_ar: 'كريم مجدي', full_name_en: 'Karim Magdy', department_id: 'd2' },
]
const BALANCES = [
  {
    id: 'b1',
    employee_id: 'e1',
    leave_type_id: 'annual',
    year,
    entitled: 21,
    carried: 0,
    adjusted: 0,
    used: 7,
    pending: 3,
    available: 11,
  },
  {
    id: 'b2',
    employee_id: 'e2',
    leave_type_id: 'sick',
    year,
    entitled: 15,
    carried: 0,
    adjusted: 0,
    used: 1,
    pending: 1,
    available: 13,
  },
]

function setup(path = '/hr/leaves', session = hrSession, before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('leave_requests', { data: REQUESTS, error: null })
  f.table('leave_calendar', { data: CALENDAR, error: null })
  f.table('leave_balances', { data: BALANCES, error: null })
  f.table('employee_directory', { data: PEOPLE, error: null })
  f.table('leave_types', {
    data: [
      { id: 'annual', name_ar: 'سنوية', name_en: 'Annual', tracks_balance: true, sort_order: 1 },
      { id: 'sick', name_ar: 'مرضية', name_en: 'Sick', tracks_balance: true, sort_order: 2 },
    ],
    error: null,
  })
  f.table('branches', { data: [], error: null })
  f.table('departments', {
    data: [
      { id: 'd1', name_ar: 'الموبايل', name_en: 'Mobile' },
      { id: 'd2', name_ar: 'الدعم الفني', name_en: 'Support' },
    ],
    error: null,
  })
  f.table('holidays', {
    data: [
      { id: 'h0', date: '2020-01-07', name_ar: 'قديمة', name_en: 'Old' },
      { id: 'h1', date: `${year + 1}-01-07`, name_ar: 'عيد الميلاد المجيد', name_en: 'Coptic Christmas' },
    ],
    error: null,
  })
  f.rpc('decidable_leave_requests', { data: ['q1', 'q2', 'q3'], error: null })
  before?.(f)
  const r = renderWithProviders(<HrLeavesPage />, {
    session,
    path,
    routes: [
      { path: '/hr/leaves', element: <HrLeavesPage /> },
      { path: '/hr/settings', element: <h1>settings page</h1> },
    ],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('helpers: same-department conflicts, people on leave per day', () => {
  const c = conflictsFor(REQUESTS[0]!, 'd1', CALENDAR)
  expect(c.map((x) => x.employee_id)).toEqual(['e4'])
  expect(conflictsFor(REQUESTS[0]!, null, CALENDAR)).toEqual([])
  const counts = leaveCounts(month, [
    { employee_id: 'a', start_date: d(1), end_date: d(3) },
    { employee_id: 'b', start_date: d(3), end_date: d(3) },
    { employee_id: 'a', start_date: d(3), end_date: d(4) },
  ])
  expect([counts.get(d(1)), counts.get(d(3)), counts.get(d(4)), counts.get(d(5))]).toEqual([1, 2, 1, 0])
})

test('requests: subtitle, rows with type · days, balance after, path, conflict note; only rows the server allows are selectable', async () => {
  // Hoda's request is the signed-in HR person's own
  setup('/hr/leaves', hrSession, (f) => f.rpc('decidable_leave_requests', { data: ['q1', 'q3'], error: null }))
  expect(await screen.findByText('3 طلب مستني · 1 في إجازة النهارده')).toBeInTheDocument()
  const table = await screen.findByRole('table', { name: 'الطلبات' })
  const ahmed = within(table).getByText('أحمد سمير').closest('tr')!
  expect(within(ahmed).getByText('الموبايل')).toBeInTheDocument()
  expect(within(ahmed).getByText('سنوية · 3 يوم')).toBeInTheDocument()
  expect(within(ahmed).getByText('14 ← 11')).toBeInTheDocument()
  expect(within(ahmed).getByText('مستني HR')).toBeInTheDocument()
  expect(within(ahmed).getByText(/تعارض مع سارة محمود/)).toBeInTheDocument()
  const hoda = within(table).getByText('هدى نبيل').closest('tr')!
  expect(within(hoda).getByText('تقرير طبي · مرفق')).toBeInTheDocument()
  const sherif = within(table).getByText('شريف عماد').closest('tr')!
  expect(within(sherif).getByText('عند المدير')).toBeInTheDocument()
  expect(within(sherif).getByRole('checkbox')).toBeEnabled()
  expect(within(hoda).getByRole('checkbox')).toBeDisabled()
  expect(within(ahmed).getByRole('checkbox')).toBeEnabled()
})

test('bulk: every stage → approve says the manager is skipped → hr_bulk_decide_leaves; reject needs a note', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/leaves', hrSession, (f) =>
    f.rpc('hr_bulk_decide_leaves', { data: { decided: ['q1', 'q2', 'q3'], skipped: [] }, error: null }),
  )
  await screen.findByRole('table', { name: 'الطلبات' })
  expect(screen.getByRole('button', { name: 'اعتماد المحدد' })).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: 'تحديد الكل' }))
  expect(screen.getByText('3 متحددين')).toBeInTheDocument()
  expect(screen.getByText('· 1 لسه عند المدير')).toBeInTheDocument()
  // reject: note required
  await user.click(screen.getByRole('button', { name: 'رفض' }))
  let dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByRole('button', { name: 'رفض' })).toBeDisabled()
  await user.click(within(dlg).getByRole('button', { name: 'إلغاء' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  // approve
  await user.click(screen.getByRole('button', { name: 'اعتماد المحدد' }))
  dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByText(/1 من المحدد لسه عند المدير المباشر/)).toBeInTheDocument()
  await user.click(within(dlg).getByRole('button', { name: 'موافقة' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const call = f.calls.find((c) => c.rpc === 'hr_bulk_decide_leaves')!.args[0] as Record<string, unknown>
  expect(call).toMatchObject({ p_approve: true, p_note: null })
  expect([...(call.p_requests as string[])].sort()).toEqual(['q1', 'q2', 'q3'])
})

test('a next-year request shows that its balance was checked, not a negative number', async () => {
  setup('/hr/leaves', hrSession, (f) => {
    f.table('leave_requests', {
      data: [{ ...REQUESTS[0]!, start_date: `${year + 1}-02-14`, end_date: `${year + 1}-02-16` }],
      error: null,
    })
    f.table('leave_balances', { data: [{ ...BALANCES[0]!, year: year + 1, available: -1.5 }], error: null })
  })
  expect(await screen.findByText('رصيد السنة الجاية · اتراجع وقت الطلب')).toBeInTheDocument()
})

test('calendar heatmap (approved only, asked of the server) + upcoming holidays (past ones hidden)', async () => {
  const { f } = setup()
  const grid = await screen.findByRole('grid', { name: new RegExp(String(year)) })
  const c14 = within(grid).getAllByRole('gridcell')[13]!
  // the fake ignores filters → Ahmed (pending) + Sara; the real query asks for approved rows only
  expect(c14.getAttribute('aria-label')).toMatch(/14 .*: (2 في إجازة|إجازة أسبوعية|عطلة أسبوعية)/)
  expect(f.calls.some((c) => c.table === 'leave_calendar' && c.op === 'eq' && c.args[1] === 'approved')).toBe(true)
  expect(screen.getByText('عيد الميلاد المجيد')).toBeInTheDocument()
  expect(screen.queryByText('قديمة')).toBeNull()
})

test('holidays tab: add → insert with tenant; delete → confirm → delete by id', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/leaves?tab=holidays')
  expect(await screen.findByText('قديمة')).toBeInTheDocument()
  const add = screen.getByRole('button', { name: 'إضافة عطلة' })
  expect(add).toBeDisabled()
  await user.type(screen.getByLabelText('التاريخ'), `${year + 1}-01-25`)
  await user.type(screen.getByLabelText('اسم العطلة (عربي)'), 'عيد الشرطة')
  await user.click(add)
  await waitFor(() => expect(f.calls.some((c) => c.table === 'holidays' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'holidays' && c.op === 'insert')!.args[0]).toEqual({
    date: `${year + 1}-01-25`,
    name_ar: 'عيد الشرطة',
    name_en: null,
    tenant_id: 't1',
  })
  await user.click(screen.getByRole('button', { name: 'حذف — قديمة' }))
  const dlg = await screen.findByRole('dialog')
  await user.click(within(dlg).getByRole('button', { name: 'حذف' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'holidays' && c.op === 'delete')).toBe(true))
  expect(f.calls.find((c) => c.table === 'holidays' && c.op === 'eq' && c.args[0] === 'id')!.args).toEqual(['id', 'h0'])
})

test('balances tab: table per employee and type; adjust validates and updates `adjusted`', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/leaves?tab=balances')
  const table = await screen.findByRole('table', { name: 'الأرصدة' })
  const row = (await within(table).findByText('أحمد سمير')).closest('tr')!
  expect(within(row).getByText('21')).toBeInTheDocument()
  expect(within(row).getByText('11')).toBeInTheDocument()
  await user.click(within(row).getByRole('button', { name: /تعديل الرصيد — أحمد سمير/ }))
  const dlg = await screen.findByRole('dialog')
  const input = within(dlg).getByRole('spinbutton')
  await user.clear(input)
  await user.type(input, '1.3')
  expect(within(dlg).getByRole('button', { name: 'حفظ التغييرات' })).toBeDisabled()
  await user.clear(input)
  await user.type(input, '2.5')
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'leave_balances' && c.op === 'update')).toBe(true))
  expect(f.calls.find((c) => c.table === 'leave_balances' && c.op === 'update')!.args[0]).toEqual({ adjusted: 2.5 })
})

test('policies tab goes to Settings → leave policies', async () => {
  const user = userEvent.setup()
  const { router } = setup()
  await user.click(await screen.findByRole('tab', { name: 'السياسات' }))
  expect(router.state.location.pathname).toBe('/hr/settings')
  expect(router.state.location.search).toBe('?tab=leave_policies')
})

test('read-only role: no selection, no bulk bar, no adjust', async () => {
  setup('/hr/leaves', { ...hrSession, roles: ['employee', 'executive'] }, (f) =>
    f.rpc('decidable_leave_requests', { data: [], error: null }),
  )
  await screen.findByRole('table', { name: 'الطلبات' })
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.queryByRole('button', { name: 'اعتماد المحدد' })).toBeNull()
})

test('executive standing in for a sole HR person can decide only that request (D22)', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/leaves', { ...hrSession, roles: ['employee', 'executive'] }, (f) => {
    f.rpc('decidable_leave_requests', { data: ['q1'], error: null })
    f.rpc('hr_bulk_decide_leaves', { data: { decided: ['q1'], skipped: [] }, error: null })
  })
  await screen.findByRole('table', { name: 'الطلبات' })
  await user.click(screen.getByRole('checkbox', { name: 'تحديد الكل' }))
  expect(screen.getByText('1 متحددين')).toBeInTheDocument()
  expect(screen.queryByText(/لسه عند المدير/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'اعتماد المحدد' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'موافقة' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'hr_bulk_decide_leaves')?.args[0]).toMatchObject({ p_requests: ['q1'] }),
  )
})

test('English', async () => {
  setLang('en')
  setup()
  expect(await screen.findByRole('heading', { level: 1, name: 'Leaves' })).toBeInTheDocument()
  expect(await screen.findByText('Ahmed Samir')).toBeInTheDocument()
  expect(screen.getByText('14 → 11')).toBeInTheDocument()
})

test('approved leaves: cancel needs a reason, only where the server allows it (D25)', async () => {
  const user = userEvent.setup()
  const OK = (id: string, employee_id: string) => ({ ...REQUESTS[0]!, id, employee_id, status: 'approved' })
  const { f } = setup('/hr/leaves', hrSession, (f) => {
    f.table('leave_requests', { data: [OK('a1', 'e4'), OK('a2', 'e5')], error: null })
    f.rpc('cancellable_leave_requests', { data: ['a1'], error: null }) // e5 is the signed-in HR person
    f.rpc('hr_cancel_leave_request', { data: { id: 'a1' }, error: null })
  })
  const list = await screen.findByRole('list', { name: 'إجازات متوافق عليها' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(2)
  expect(within(list).getAllByRole('button')).toHaveLength(1)
  await user.click(within(list).getByRole('button', { name: 'إلغاء إجازة سارة محمود' }))
  const dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByText(/أي يوم فات من غير حضور هيتحسب غياب/)).toBeInTheDocument()
  const go = within(dlg).getByRole('button', { name: 'إلغاء الإجازة' })
  expect(go).toBeDisabled()
  await user.type(within(dlg).getByRole('textbox'), 'رجع الشغل')
  await user.click(go)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(f.calls.find((c) => c.rpc === 'hr_cancel_leave_request')?.args[0]).toEqual({
    p_request: 'a1',
    p_reason: 'رجع الشغل',
  })
})
