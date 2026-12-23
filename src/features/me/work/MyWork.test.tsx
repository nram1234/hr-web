import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { employeeSession, renderWithProviders, setLang } from '@/test/utils'
import { addDays, weekStart } from '@/features/projects/logic'
import { localDateKey } from '@/lib/format'
import type { AppSession } from '@/lib/auth'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import MyTimesheetPage from './MyTimesheetPage'
import MyEvaluationPage from './MyEvaluationPage'
import MyPayslipsPage from './MyPayslipsPage'
import { canLog, cellState, parseHours, weekStatus } from './logic'
import { missingScores } from './evalLogic'

vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-17T10:00:00Z') }) // a Thursday
afterAll(() => void vi.useRealTimers())

const WEEK = weekStart(localDateKey(new Date(), 'Africa/Cairo'))
const MEMBERS = [
  { project_id: 'p1', joined_on: null, left_on: null, project: { id: 'p1', name: 'Wasla', client_name: 'Acme', status: 'active' } },
  { project_id: 'p2', joined_on: null, left_on: null, project: { id: 'p2', name: 'Old', client_name: null, status: 'completed' } },
]
const entry = (o: object) => ({
  id: 'x',
  project_id: 'p1',
  work_date: WEEK,
  minutes: 420,
  status: 'draft',
  review_note: null,
  ...o,
})

beforeEach(() => setLang('ar'))

test('logic: hours parsing, cell lock, week status, missing scores', () => {
  expect(parseHours('7.5')).toBe(450)
  expect(parseHours('٧٫٥')).toBe(450)
  expect(parseHours('7:30')).toBe(450)
  expect(parseHours('')).toBe(0)
  expect(parseHours('25')).toBeNull()
  expect(parseHours('abc')).toBeNull()
  expect(cellState([])).toBe('editable')
  expect(cellState([{ status: 'rejected' }])).toBe('editable')
  expect(cellState([{ status: 'submitted' }])).toBe('locked')
  expect(cellState([{ status: 'draft' }, { status: 'draft' }])).toBe('locked')
  expect(weekStatus([])).toBe('empty')
  expect(weekStatus([{ status: 'approved', minutes: 60 }, { status: 'approved', minutes: 30 }])).toBe('approved')
  expect(weekStatus([{ status: 'approved', minutes: 60 }, { status: 'rejected', minutes: 30 }])).toBe('rejected')
  expect(weekStatus([{ status: 'approved', minutes: 60 }, { status: 'submitted', minutes: 30 }])).toBe('mixed')
  const c = (id: string, kind: 'auto' | 'manual', g: 'projects' | 'kpis' | 'discipline' | 'behavior') => ({
    id,
    name_ar: id,
    name_en: id,
    criteria_group: g,
    weight: 50,
    kind,
    sort_order: 0,
    active: true,
  })
  expect(missingScores([c('a', 'auto', 'discipline'), c('b', 'manual', 'kpis'), c('k', 'auto', 'kpis')], { b: 4 })).toEqual(['k'])
})

test('timesheet: only current projects, type hours → save inserts a draft; locked cells read-only', async () => {
  const user = userEvent.setup()
  const f = createFakeSupabase()
  fake.current = f
  f.table('project_members', { data: MEMBERS, error: null })
  f.table(
    'timesheet_entries',
    { data: [entry({ id: 'e-sub', work_date: addDays(WEEK, 1), status: 'submitted', minutes: 480 })], error: null },
    { data: null, error: null },
  )
  renderWithProviders(<MyTimesheetPage />, { session: employeeSession, path: '/me/timesheet', routes: [{ path: '/me/timesheet', element: <MyTimesheetPage /> }] })
  const table = await screen.findByRole('table', { name: 'ساعات الأسبوع' })
  expect(within(table).getByText('Wasla')).toBeInTheDocument()
  expect(within(table).queryByText('Old')).not.toBeInTheDocument()
  expect(screen.getByText('في المراجعة')).toBeInTheDocument()
  const cells = within(table).getAllByRole('textbox')
  expect(cells).toHaveLength(4) // Sunday to today (Thursday) minus the submitted one
  await user.type(cells[0]!, '7.5')
  await user.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'timesheet_entries' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'timesheet_entries' && c.op === 'insert')?.args[0]).toMatchObject({
    tenant_id: 't1',
    employee_id: 'e1',
    project_id: 'p1',
    work_date: WEEK,
    minutes: 450,
    status: 'draft',
  })
})

test('timesheet: rejected note shown, invalid hours blocked, submit week → submit_timesheet_week', async () => {
  const user = userEvent.setup()
  const f = createFakeSupabase()
  fake.current = f
  f.table('project_members', { data: MEMBERS, error: null })
  f.table('timesheet_entries', {
    data: [entry({ id: 'e-rej', status: 'rejected', review_note: 'الساعات كتير على المهمة دي' })],
    error: null,
  })
  f.rpc('submit_timesheet_week', { data: 1, error: null })
  renderWithProviders(<MyTimesheetPage />, { session: employeeSession, path: '/me/timesheet', routes: [{ path: '/me/timesheet', element: <MyTimesheetPage /> }] })
  expect(await screen.findByText('الساعات كتير على المهمة دي')).toBeInTheDocument()
  const cell = screen.getAllByRole('textbox')[1]!
  await user.type(cell, 'x')
  await user.click(screen.getByRole('button', { name: 'إرسال للمراجعة' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'إرسال للمراجعة' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('اكتب الساعات كرقم')
  expect(f.calls.some((c) => c.rpc === 'submit_timesheet_week')).toBe(false)
  await user.clear(cell)
  await user.click(screen.getByRole('button', { name: 'إرسال للمراجعة' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'إرسال للمراجعة' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'submit_timesheet_week')?.args[0]).toEqual({ p_week_start: WEEK }),
  )
})

const CYCLE = {
  id: 'c1',
  type: 'monthly',
  name: null,
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  stage: 'self',
  weights: { projects: 40, kpis: 25, discipline: 20, behavior: 15 },
  deadlines: { self: '2026-12-10' },
  opened_at: '2026-12-01T08:00:00Z',
  published_at: null,
}
const CRITERIA = [
  { id: 'k1', name_ar: 'جودة الشغل', name_en: 'Quality', criteria_group: 'kpis', weight: 100, kind: 'manual', sort_order: 1, active: true },
  { id: 'd1', name_ar: 'الالتزام بالمواعيد', name_en: 'Punctuality', criteria_group: 'discipline', weight: 100, kind: 'auto', sort_order: 2, active: true },
  { id: 'b1', name_ar: 'التعاون', name_en: 'Teamwork', criteria_group: 'behavior', weight: 100, kind: 'manual', sort_order: 3, active: true },
]
const form = (o: object) => ({
  id: 'f-self',
  cycle_id: 'c1',
  employee_id: 'e1',
  kind: 'self',
  scores: {},
  auto_scores: {},
  total: null,
  notes: null,
  development_plan: null,
  status: 'draft',
  cycle: CYCLE,
  ...o,
})

test('evaluation: self form — auto criteria not scored, missing blocked, submit → submit_evaluation; result breakdown', async () => {
  const user = userEvent.setup()
  const f = createFakeSupabase()
  fake.current = f
  f.table('evaluations', {
    data: [form({}), form({ id: 'f-old', cycle: { ...CYCLE, id: 'c0', stage: 'calibration' } })],
    error: null,
  })
  f.table('evaluation_results', {
    data: [
      {
        id: 'r1',
        cycle_id: 'c0',
        final_total: 82.5,
        band: 'good',
        breakdown: { projects: 34, kpis: 20, discipline: 16, behavior: 12.5 },
        manager_note: 'شغل ممتاز على Wasla',
        published_at: '2026-11-05T08:00:00Z',
        cycle: { ...CYCLE, id: 'c0', period_start: '2026-10-01', stage: 'published' },
      },
    ],
    error: null,
  })
  f.table('evaluation_criteria', { data: CRITERIA, error: null })
  f.table('employee_directory', { data: [], error: null })
  f.rpc('submit_evaluation', { data: { total: 80 }, error: null })
  renderWithProviders(<MyEvaluationPage />, { session: employeeSession, path: '/me/evaluation', routes: [{ path: '/me/evaluation', element: <MyEvaluationPage /> }] })
  expect(await screen.findByText('82.5')).toBeInTheDocument()
  expect(screen.getByText('شغل ممتاز على Wasla')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'ابدأ التقييم' })).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'ابدأ التقييم' }))
  expect(screen.getByText('تلقائي')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'جودة الشغل: 4' }))
  await user.click(screen.getByRole('button', { name: 'إرسال التقييم' }))
  expect(screen.getByRole('alert')).toHaveTextContent('فاضل معيار واحد من غير درجة')
  await user.click(screen.getByRole('radio', { name: 'التعاون: 5' }))
  await user.click(screen.getByRole('button', { name: 'إرسال التقييم' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'إرسال التقييم' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'submit_evaluation')?.args[0]).toEqual({
      p_evaluation: 'f-self',
      p_scores: { k1: 4, b1: 5 },
      p_notes: undefined,
      p_development_plan: undefined,
    }),
  )
})

test('payslips: current pay and the latest published payslip', async () => {
  const f = createFakeSupabase()
  fake.current = f
  const slip = {
    id: 's1',
    run_id: 'r1',
    employee_id: 'e1',
    department_id: 'd1',
    currency: 'EGP',
    base_salary: 21000,
    allowances: 3500,
    gross: 24500,
    overtime_minutes: 0,
    overtime_pay: 0,
    absent_days: 0,
    absence_deduction: 0,
    late_minutes: 0,
    late_deduction: 0,
    unpaid_leave_days: 0,
    unpaid_leave_deduction: 0,
    adjustments: 0,
    adjustment_note: null,
    net: 24500,
    run: { period_month: '2026-11-01' },
  }
  f.table('payslips', { data: [slip], error: null })
  f.table('employee_compensation', {
    data: [
      {
        id: 'c1',
        employee_id: 'e1',
        effective_from: '2026-01-01',
        base_salary: 21000,
        housing_allowance: 2500,
        transport_allowance: 1000,
        other_allowance: 0,
        currency: 'EGP',
        note: null,
      },
    ],
    error: null,
  })
  const s: AppSession = employeeSession
  renderWithProviders(<MyPayslipsPage />, { session: s, path: '/me/payslips', routes: [{ path: '/me/payslips', element: <MyPayslipsPage /> }] })
  expect(await screen.findByText('24,500 EGP')).toBeInTheDocument()
  expect(screen.getByText(/قسيمة نوفمبر/)).toBeInTheDocument()
  expect(screen.getAllByText('24,500').length).toBeGreaterThan(0)
})

test('timesheet: unsaved hours → asks before changing week or page; staying keeps them', async () => {
  const user = userEvent.setup()
  const f = createFakeSupabase()
  fake.current = f
  f.table('project_members', { data: MEMBERS, error: null })
  f.table('timesheet_entries', { data: [], error: null })
  const { router } = renderWithProviders(<></>, {
    session: employeeSession,
    path: '/me/timesheet',
    routes: [
      { path: '/me/timesheet', element: <MyTimesheetPage /> },
      { path: '/me', element: <p>home</p> },
    ],
  })
  const cell = () => screen.getAllByRole('textbox')[0]!
  const answer = async (name: string) =>
    user.click(within(await screen.findByRole('dialog')).getByRole('button', { name }))
  await screen.findByRole('table')
  await user.type(cell(), '7')

  await user.click(screen.getByRole('button', { name: 'الأسبوع السابق' }))
  await answer('إلغاء')
  expect(cell()).toHaveValue('7')

  await act(() => router.navigate('/me'))
  await answer('إلغاء')
  expect(router.state.location.pathname).toBe('/me/timesheet')
  expect(cell()).toHaveValue('7')

  const closing = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(closing)
  expect(closing.defaultPrevented).toBe(true)

  await user.click(screen.getByRole('button', { name: 'الأسبوع السابق' }))
  await answer('سيبها من غير حفظ')
  await waitFor(() => expect(cell()).toHaveValue(''))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  await user.click(screen.getByRole('button', { name: 'الأسبوع التالي' })) // nothing unsaved → no question
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.type(cell(), '3')
  await act(() => router.navigate('/me'))
  await answer('سيبها من غير حفظ')
  expect(await screen.findByText('home')).toBeInTheDocument()
})

test('timesheet: future days and days off the project are closed; next week is not reachable', async () => {
  const range = { joined_on: '2026-12-14', left_on: '2026-12-16' }
  expect(canLog(range, '2026-12-13', '2026-12-17')).toBe(false)
  expect(canLog(range, '2026-12-16', '2026-12-17')).toBe(true)
  expect(canLog(range, '2026-12-17', '2026-12-17')).toBe(false)
  expect(canLog({ joined_on: null, left_on: null }, '2026-12-18', '2026-12-17')).toBe(false)
  const f = createFakeSupabase()
  fake.current = f
  f.table('project_members', { data: [{ ...MEMBERS[0], ...range }], error: null })
  f.table('timesheet_entries', { data: [], error: null })
  renderWithProviders(<MyTimesheetPage />, { session: employeeSession, path: '/me/timesheet', routes: [{ path: '/me/timesheet', element: <MyTimesheetPage /> }] })
  await screen.findByRole('table')
  expect(screen.getAllByRole('textbox')).toHaveLength(3)
  expect(screen.getByRole('button', { name: 'الأسبوع التالي' })).toBeDisabled()
})

test('timesheet: more than 24 h in a day over two projects is stopped; moving hours lowers first', async () => {
  const user = userEvent.setup()
  const f = createFakeSupabase()
  fake.current = f
  const two = { ...MEMBERS[0], project_id: 'p3', project: { id: 'p3', name: 'Zeta', client_name: null, status: 'active' } }
  f.table('project_members', { data: [MEMBERS[0], two], error: null })
  f.table('timesheet_entries', { data: [entry({ id: 'z', project_id: 'p3', minutes: 1200 })], error: null })
  renderWithProviders(<MyTimesheetPage />, { session: employeeSession, path: '/me/timesheet', routes: [{ path: '/me/timesheet', element: <MyTimesheetPage /> }] })
  await screen.findByRole('table')
  const cells = screen.getAllByRole('textbox') // 5 days of Wasla, then 5 of Zeta
  await user.type(cells[0]!, '8')
  await user.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('أكتر من 24 ساعة')
  const writes = () => f.calls.filter((c) => c.table === 'timesheet_entries' && ['insert', 'update'].includes(c.op))
  expect(writes()).toHaveLength(0)
  await user.clear(cells[5]!)
  await user.type(cells[5]!, '16')
  await user.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
  await waitFor(() => expect(writes().map((c) => c.op)).toEqual(['update', 'insert']))
})
