import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, employeeSession, setLang } from '@/test/utils'
import { qk } from '@/lib/queryClient'
import { attachmentPath } from './api'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import MyLeavesPage from './MyLeavesPage'

const T = (id: string, code: string, name_ar: string, name_en: string, over = {}) => ({
  id,
  code,
  name_ar,
  name_en,
  tracks_balance: true,
  requires_attachment: false,
  allows_half_day: true,
  max_days_per_request: null,
  sort_order: 0,
  ...over,
})
const types = [
  T('annual', 'annual', 'سنوية', 'Annual'),
  T('casual', 'casual', 'عارضة', 'Casual'),
  T('sick', 'sick', 'مرضية', 'Sick', { requires_attachment: true }),
]
const B = (id: string, entitled: number, available: number, pending = 0) => ({
  leave_type_id: id,
  year: 2026,
  entitled,
  carried: 0,
  adjusted: 0,
  used: entitled - available - pending,
  pending,
  available,
})
const requests = [
  {
    id: 'r1',
    leave_type_id: 'annual',
    start_date: '2026-12-13',
    end_date: '2026-12-15',
    half_day: false,
    half_day_part: null,
    working_days: 3,
    reason: null,
    attachment_path: null,
    status: 'pending_manager',
    decision_note: null,
    created_at: '2026-12-02T08:00:00Z',
  },
  {
    id: 'r2',
    leave_type_id: 'casual',
    start_date: '2026-11-03',
    end_date: '2026-11-03',
    half_day: false,
    half_day_part: null,
    working_days: 1,
    reason: null,
    attachment_path: null,
    status: 'rejected',
    decision_note: 'تعارض مع تسليم المشروع',
    created_at: '2026-11-01T08:00:00Z',
  },
]
const preview = (over = {}) => ({
  leave_type_id: 'annual',
  start_date: '2026-12-20',
  end_date: '2026-12-22',
  half_day: false,
  working_days: 3,
  tracks_balance: true,
  balance_before: 14,
  balance_after: 11,
  requires_attachment: false,
  conflicts: [
    {
      employee_id: 'e2',
      full_name_ar: 'سارة محمود',
      full_name_en: 'Sara Mahmoud',
      start_date: '2026-12-21',
      end_date: '2026-12-21',
      status: 'approved',
    },
  ],
  team: { department_id: 'd', size: 6, min_present: 4, min_presence: 4, ok: true },
  approval_path: [
    { step: 'employee' },
    { step: 'manager', full_name_ar: 'محمد علي', full_name_en: 'Mohamed Ali' },
    { step: 'hr' },
  ],
  errors: [],
  can_submit: true,
  ...over,
})

function setup(over: { types?: unknown[]; balances?: unknown[]; requests?: unknown[]; gender?: string | null } = {}) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('leave_types', { data: over.types ?? types, error: null })
  f.table('leave_balances', {
    data: over.balances ?? [B('annual', 21, 14, 3), B('casual', 6, 4), B('sick', 15, 13)],
    error: null,
  })
  f.table('leave_requests', { data: over.requests ?? requests, error: null })
  f.table('employees', { data: { gender: over.gender === undefined ? 'male' : over.gender }, error: null })
  f.table('holidays', {
    data: [{ date: '2027-01-07', name_ar: 'عيد الميلاد المجيد', name_en: 'Coptic Christmas' }],
    error: null,
  })
  renderWithProviders(<MyLeavesPage />, {
    session: employeeSession,
    queryData: [[qk('t1', 'me', employeeSession.userId), { employeeId: 'e1', tenant: { timezone: 'Africa/Cairo' } }]],
  })
  return f
}
const rpcCalls = (f: FakeSupabase, n: string) =>
  f.calls.filter((c) => c.rpc === n).map((c) => c.args[0] as Record<string, unknown>)

async function fillDates(dlg: HTMLElement, from: string, to: string) {
  await userEvent.type(within(dlg).getByLabelText('من'), from)
  await userEvent.type(within(dlg).getByLabelText('إلى'), to)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-05T09:00:00Z') }) // the form refuses past dates
  setLang('ar')
})
afterEach(() => vi.useRealTimers())

test('attachment path is tenant/employee scoped', () => {
  const f = new File(['x'], 'Report.PDF', { type: 'application/pdf' })
  expect(attachmentPath('t1', 'e1', f, 'abc')).toBe('t1/e1/leave-abc.pdf')
})

test('ar: annual hero, balances, requests with status words, cancel pending', async () => {
  const f = setup()
  expect(await screen.findByText('متبقي لك 14 يوم')).toBeInTheDocument()
  expect(screen.getByText('3 محجوز في طلبات', { exact: false })).toBeInTheDocument()
  expect(within(screen.getByRole('list', { name: 'الأرصدة' })).getByText('عارضة')).toBeInTheDocument()
  expect(screen.getByText('عند مديرك')).toBeInTheDocument()
  expect(screen.getByText('مرفوضة')).toBeInTheDocument()
  expect(screen.getByText('«تعارض مع تسليم المشروع»', { exact: false })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'إلغاء الطلب' })).toHaveLength(1)
  f.rpc('cancel_leave_request', { data: { ...requests[0], status: 'cancelled' }, error: null })
  await userEvent.click(screen.getByRole('button', { name: 'إلغاء الطلب' }))
  const dlg = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'))
  await userEvent.click(within(dlg).getByRole('button', { name: 'إلغاء الطلب' }))
  await waitFor(() => expect(rpcCalls(f, 'cancel_leave_request')).toEqual([{ p_request: 'r1' }]))
})

test('daily accrual: fractional balance kept and shown as accrued so far', async () => {
  setup({
    types: [T('annual', 'annual', 'سنوية', 'Annual', { accrual: { daily: true } }), types[1]],
    balances: [{ ...B('annual', 19.68, 10.47), used: 9.21 }, B('casual', 6, 4)],
  })
  expect(await screen.findByText('متبقي لك 10.47 يوم')).toBeInTheDocument()
  expect(screen.getAllByText('من 19.68 يوم مستحقة حتى اليوم', { exact: false }).length).toBeGreaterThan(0)
  expect(screen.getAllByText('من 6 يوم', { exact: false }).length).toBeGreaterThan(0)
})

const genderTypes = [
  ...types,
  T('maternity', 'maternity', 'أمومة', 'Maternity', { tracks_balance: false, allowed_gender: 'female' }),
  T('paternity', 'paternity', 'أبوة', 'Paternity', { tracks_balance: false, allowed_gender: 'male' }),
  T('unpaid', 'unpaid', 'بدون مرتب', 'Unpaid', { tracks_balance: false, allowed_gender: 'all' }),
]
const typeOptions = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /طلب جديد/ }))
  const dlg = await screen.findByRole('dialog')
  return within(within(dlg).getByLabelText('نوع الإجازة'))
    .getAllByRole('option')
    .map((o) => o.textContent?.split(' · ')[0])
}

test('gender: male sees no maternity, female sees no paternity, not set sees only types for all', async () => {
  setup({ types: genderTypes, gender: 'male' })
  expect(await typeOptions()).toEqual(['سنوية', 'عارضة', 'مرضية', 'أبوة', 'بدون مرتب'])
})
test('gender: female', async () => {
  setup({ types: genderTypes, gender: 'female' })
  expect(await typeOptions()).toEqual(['سنوية', 'عارضة', 'مرضية', 'أمومة', 'بدون مرتب'])
})
test('gender: not set yet', async () => {
  setup({ types: genderTypes, gender: null })
  expect(await typeOptions()).toEqual(['سنوية', 'عارضة', 'مرضية', 'بدون مرتب'])
})

test('new request: live preview mapping (days, balance after, team conflict, path) and submit payload', async () => {
  const f = setup()
  f.rpc('leave_request_preview', { data: preview(), error: null })
  f.rpc('submit_leave_request', { data: { id: 'r9' }, error: null })
  await userEvent.click(await screen.findByRole('button', { name: /طلب جديد/ }))
  const dlg = await screen.findByRole('dialog')
  await fillDates(dlg, '2026-12-20', '2026-12-22')
  expect(await within(dlg).findByText('الرصيد بعدها', { exact: false })).toBeInTheDocument()
  expect(within(dlg).getByText('11')).toBeInTheDocument()
  expect(within(dlg).getByText(/سارة محمود من فريقك في إجازة/)).toBeInTheDocument()
  expect(within(dlg).getByText(/الفريق هيبقى 4 من 6، والحد الأدنى 4/)).toBeInTheDocument()
  expect(within(dlg).getByText(/إنت ← محمد علي \(مديرك\) ← الـ HR/)).toBeInTheDocument()
  expect(rpcCalls(f, 'leave_request_preview').at(-1)).toEqual({
    p_type: 'annual',
    p_start: '2026-12-20',
    p_end: '2026-12-22',
    p_half_day: false,
  })
  await userEvent.type(within(dlg).getByLabelText(/ملاحظة لمديرك/), 'سفر عائلي')
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(rpcCalls(f, 'submit_leave_request')[0]).toEqual({
    p_type: 'annual',
    p_start: '2026-12-20',
    p_end: '2026-12-22',
    p_half_day: false,
    p_half_day_part: null,
    p_reason: 'سفر عائلي',
    p_attachment_path: null,
  })
})

test('preview errors block submit; sick leave needs an attachment, which is uploaded first', async () => {
  const f = setup()
  f.rpc('leave_request_preview', {
    data: preview({ errors: ['insufficient_balance'], can_submit: false, conflicts: [] }),
    error: null,
  })
  await userEvent.click(await screen.findByRole('button', { name: /طلب جديد/ }))
  const dlg = await screen.findByRole('dialog')
  await fillDates(dlg, '2026-12-20', '2026-12-22')
  expect(await within(dlg).findByText('الرصيد مش كفاية.')).toBeInTheDocument()
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  expect(rpcCalls(f, 'submit_leave_request')).toHaveLength(0)

  f.rpc('leave_request_preview', {
    data: preview({ requires_attachment: true, conflicts: [], leave_type_id: 'sick' }),
    error: null,
  })
  f.rpc('submit_leave_request', { data: { id: 'r9' }, error: null })
  await userEvent.selectOptions(within(dlg).getByLabelText('نوع الإجازة'), 'sick')
  expect(await within(dlg).findByText('مرفق (مطلوب للنوع ده)')).toBeInTheDocument()
  await userEvent.upload(
    within(dlg).getByLabelText('مرفق (مطلوب للنوع ده)'),
    new File(['%PDF'], 'تقرير.pdf', { type: 'application/pdf' }),
  )
  await waitFor(() => expect(within(dlg).getByRole('button', { name: 'ابعت الطلب' })).toBeEnabled())
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  await waitFor(() => expect(rpcCalls(f, 'submit_leave_request')).toHaveLength(1))
  const up = f.calls.find((c) => c.op === 'upload')!
  expect(up.table).toBe('storage:attachments')
  expect(String(up.args[0])).toMatch(/^t1\/e1\/leave-.+\.pdf$/)
  expect(rpcCalls(f, 'submit_leave_request')[0]).toMatchObject({ p_type: 'sick', p_attachment_path: up.args[0] })
})

test('en: copy and LTR path arrows', async () => {
  setLang('en')
  setup()
  expect(await screen.findByText('14 days left')).toBeInTheDocument()
  expect(screen.getByText('With your manager')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('radio', { name: 'Holidays' }))
  expect(await screen.findByText('Coptic Christmas')).toBeInTheDocument()
})

const openForm = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /طلب جديد/ }))
  return screen.findByRole('dialog')
}

test.each([
  ['executive', 'مسار الموافقة: إنت ← الإدارة العليا'],
  ['none', 'مسار الموافقة: إنت ← مفيش حد غيرك يقدر يوافق، لازم يتضاف HR أو إدارة عليا'],
])('approval path of the only HR person: %s', async (step, text) => {
  const f = setup()
  f.rpc('leave_request_preview', {
    data: preview({ conflicts: [], approval_path: [{ step: 'employee' }, { step }] }),
    error: null,
  })
  await userEvent.click(await screen.findByRole('button', { name: /طلب جديد/ }))
  const dlg = await screen.findByRole('dialog')
  await fillDates(dlg, '2026-12-24', '2026-12-24')
  expect(await within(dlg).findByText(text)).toBeInTheDocument()
})

test('next year: expected balance on the start date (D24)', async () => {
  const f = setup()
  f.rpc('leave_request_preview', {
    data: preview({
      conflicts: [],
      projected: true,
      balance_after: 0.58,
      start_date: '2027-01-10',
      end_date: '2027-01-11',
    }),
    error: null,
  })
  const dlg = await openForm()
  await fillDates(dlg, '2027-01-10', '2027-01-11')
  expect(await within(dlg).findByText('الرصيد المتوقع بعدها', { exact: false })).toHaveTextContent('0.58')
})

test('days already booked for next year have their own message', async () => {
  const f = setup()
  f.rpc('leave_request_preview', {
    data: preview({ conflicts: [], errors: ['reserved_next_year'], can_submit: false }),
    error: null,
  })
  const dlg = await openForm()
  await fillDates(dlg, '2026-12-27', '2026-12-28')
  expect(await within(dlg).findByText(/محجوزة لإجازة السنة الجاية/)).toBeInTheDocument()
})

test('attachment: a refused file replaces nothing silently — the earlier PDF is not sent behind it', async () => {
  const f = setup()
  f.rpc('leave_request_preview', { data: preview({ conflicts: [] }), error: null })
  f.rpc('submit_leave_request', { data: { id: 'r9' }, error: null })
  const user = userEvent.setup({ applyAccept: false })
  const dlg = await openForm()
  await fillDates(dlg, '2026-12-20', '2026-12-22')
  const input = within(dlg).getByLabelText(/مرفق/) as HTMLInputElement
  await user.upload(input, new File(['x'], 'ok.pdf', { type: 'application/pdf' }))
  await user.upload(input, new File(['x'], 'virus.exe', { type: 'application/x-msdownload' }))
  expect(within(dlg).getByText('نوع الملف مش مدعوم. ارفع PDF أو صورة.')).toBeInTheDocument()
  await within(dlg).findByText('الرصيد بعدها', { exact: false })
  await user.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  await waitFor(() => expect(rpcCalls(f, 'submit_leave_request')).toHaveLength(1))
  expect(rpcCalls(f, 'submit_leave_request')[0]!.p_attachment_path).toBeNull()
  expect(f.calls.some((c) => c.op === 'upload')).toBe(false)
})

test('half day is dropped with a type that does not allow it', async () => {
  const f = setup({ types: [types[0], T('unpaid', 'unpaid', 'بدون مرتب', 'Unpaid', { allows_half_day: false })] })
  f.rpc('leave_request_preview', { data: preview({ conflicts: [] }), error: null })
  const dlg = await openForm()
  await userEvent.type(within(dlg).getByLabelText('من'), '2026-12-20')
  await userEvent.click(within(dlg).getByLabelText('نص يوم'))
  expect(within(dlg).getByLabelText('إلى')).toBeDisabled()
  await userEvent.selectOptions(within(dlg).getByLabelText('نوع الإجازة'), 'unpaid')
  expect(within(dlg).getByLabelText('إلى')).toBeEnabled()
  await waitFor(() =>
    expect(rpcCalls(f, 'leave_request_preview').at(-1)).toMatchObject({ p_type: 'unpaid', p_half_day: false }),
  )
})

test('a past date typed by hand is explained and never sent; today is fine', async () => {
  const f = setup()
  f.rpc('leave_request_preview', { data: preview({ conflicts: [] }), error: null })
  const dlg = await openForm()
  await fillDates(dlg, '2026-06-08', '2026-06-09')
  expect(within(dlg).getByText('التاريخ ده عدّى. اختار من النهارده وطالع.')).toBeInTheDocument()
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  expect(f.calls.some((c) => c.rpc)).toBe(false)
  await userEvent.clear(within(dlg).getByLabelText('من'))
  await fillDates(dlg, '2026-12-05', '2026-12-06')
  expect(within(dlg).queryByText(/التاريخ ده عدّى/)).toBeNull()
  await waitFor(() => expect(rpcCalls(f, 'leave_request_preview').at(-1)).toMatchObject({ p_start: '2026-12-05' }))
})

test('sick leave can start up to 7 days back; switching to another type refuses the same date', async () => {
  const f = setup()
  f.rpc('leave_request_preview', { data: preview({ conflicts: [], requires_attachment: true }), error: null })
  const dlg = await openForm()
  await userEvent.selectOptions(within(dlg).getByLabelText('نوع الإجازة'), 'sick')
  expect(within(dlg).getByText('المرضي ينفع يبدأ لحد 7 أيام فاتوا.')).toBeInTheDocument()
  await fillDates(dlg, '2026-11-28', '2026-11-29')
  await waitFor(() =>
    expect(rpcCalls(f, 'leave_request_preview').at(-1)).toMatchObject({ p_type: 'sick', p_start: '2026-11-28' }),
  )
  expect(within(dlg).queryByRole('alert')).toBeNull()

  await userEvent.selectOptions(within(dlg).getByLabelText('نوع الإجازة'), 'annual')
  expect(within(dlg).getByRole('alert')).toHaveTextContent('التاريخ ده عدّى. اختار من النهارده وطالع.')
  expect(rpcCalls(f, 'leave_request_preview').some((c) => c.p_type === 'annual')).toBe(false)

  await userEvent.selectOptions(within(dlg).getByLabelText('نوع الإجازة'), 'sick')
  await userEvent.clear(within(dlg).getByLabelText('من'))
  await userEvent.type(within(dlg).getByLabelText('من'), '2026-11-27')
  expect(within(dlg).getByRole('alert')).toHaveTextContent('المرضي ينفع يبدأ لحد 7 أيام فاتوا.')
})

test('too far ahead: the server answer is explained and nothing is sent', async () => {
  const f = setup()
  f.rpc('leave_request_preview', {
    data: preview({
      conflicts: [],
      team: null,
      working_days: 0,
      balance_after: null,
      errors: ['too_far'],
      can_submit: false,
    }),
    error: null,
  })
  const dlg = await openForm()
  await fillDates(dlg, '2090-01-10', '2090-01-11')
  expect(await within(dlg).findByText(/آخر يوم ينفع تطلبه هو 31 ديسمبر السنة الجاية/)).toBeInTheDocument()
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  expect(rpcCalls(f, 'submit_leave_request')).toHaveLength(0)
})

test('approved leave: cancel until it starts, then only a hint to ask HR (D25)', async () => {
  const A = (id: string, start: string, end: string) => ({
    ...requests[0]!,
    id,
    start_date: start,
    end_date: end,
    status: 'approved',
  })
  const f = setup({
    requests: [
      A('next', '2026-12-06', '2026-12-07'),
      A('now', '2026-12-05', '2026-12-08'),
      A('old', '2026-11-01', '2026-11-02'),
    ],
  })
  f.rpc('cancel_leave_request', { data: { id: 'next', status: 'cancelled' }, error: null })
  const buttons = await screen.findAllByRole('button', { name: 'إلغاء الإجازة' })
  expect(buttons).toHaveLength(1)
  expect(screen.getAllByText('بدأت. لو عايز تلغيها كلّم الـ HR.')).toHaveLength(1)
  await userEvent.click(buttons[0]!)
  const dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByText(/الأيام هترجع لرصيدك، ومديرك هيوصله إشعار/)).toBeInTheDocument()
  await userEvent.click(within(dlg).getByRole('button', { name: 'إلغاء الإجازة' }))
  await waitFor(() => expect(rpcCalls(f, 'cancel_leave_request')).toEqual([{ p_request: 'next' }]))
})
