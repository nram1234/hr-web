import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { hrSession, renderWithProviders, setLang } from '@/test/utils'
import type { AppSession } from '@/lib/auth'
import { localDateKey } from '@/lib/format'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import HrProjectsPage from './HrProjectsPage'
import { addDays, budgetPct, daysUntil, groupQueue, overallUtilization, weekStart } from './logic'

const today = localDateKey(new Date(), 'Africa/Cairo')
const execSession: AppSession = { ...hrSession, userId: 'u-x', employeeId: 'e-x', roles: ['employee', 'executive'] }

const PROJECTS = [
  {
    id: 'p1',
    name: 'تطبيق «رُكن» للتجارة',
    client_name: 'رُكن ماركت',
    status: 'active',
    start_date: '2026-09-01',
    end_date: addDays(today, 14),
    hours_budget: 1000,
    manager_id: 'e-m',
    manager_name_ar: 'محمد علي',
    manager_name_en: 'Mohamed Ali',
    members: 6,
    logged_hours: 720,
    approved_hours: 600,
    submitted_hours: 80,
    month_hours: 120,
    health: 'ok',
  },
  {
    id: 'p2',
    name: 'نظام نقاط البيع',
    client_name: 'كافيه بلدي',
    status: 'active',
    start_date: '2026-08-01',
    end_date: addDays(today, -5),
    hours_budget: 380,
    manager_id: 'e-m',
    manager_name_ar: 'محمد علي',
    manager_name_en: 'Mohamed Ali',
    members: 3,
    logged_hours: 410,
    approved_hours: 400,
    submitted_hours: 10,
    month_hours: 30,
    health: 'over',
  },
]
const UTIL = [
  {
    department_id: 'd1',
    name_ar: 'الموبايل',
    name_en: 'Mobile',
    employees: 6,
    attendance_hours: 500,
    project_hours: 440,
    utilization_pct: 88,
  },
  {
    department_id: 'd2',
    name_ar: 'المبيعات',
    name_en: 'Sales',
    employees: 4,
    attendance_hours: 300,
    project_hours: 162,
    utilization_pct: 54,
  },
]
const QUEUE = [
  {
    id: 'q1',
    employee_id: 'e1',
    project_id: 'p1',
    work_date: weekStart(today),
    minutes: 300,
    note: null,
    project: { name: 'رُكن' },
  },
  {
    id: 'q2',
    employee_id: 'e1',
    project_id: 'p1',
    work_date: addDays(weekStart(today), 1),
    minutes: 240,
    note: 'API',
    project: { name: 'رُكن' },
  },
]
const PEOPLE = [
  {
    id: 'e1',
    full_name_ar: 'أحمد سمير',
    full_name_en: 'Ahmed Samir',
    job_title: null,
    department_id: 'd1',
    manager_id: 'e-m',
    status: 'active',
  },
  {
    id: 'e-m',
    full_name_ar: 'محمد علي',
    full_name_en: 'Mohamed Ali',
    job_title: null,
    department_id: 'd1',
    manager_id: null,
    status: 'active',
  },
]

function setup(session = hrSession, before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.rpc('project_summary', { data: PROJECTS, error: null })
  f.rpc('utilization_by_department', { data: UTIL, error: null })
  f.table('timesheet_entries', { data: QUEUE, error: null })
  f.table('employee_directory', { data: PEOPLE, error: null })
  before?.(f)
  const r = renderWithProviders(<HrProjectsPage />, {
    session,
    path: '/hr/projects',
    routes: [{ path: '/hr/projects', element: <HrProjectsPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('logic: week start (Sunday), grouping per employee × week, budget %, days until, utilization', () => {
  expect(weekStart('2026-12-03')).toBe('2026-11-29') // Thursday → Sunday
  expect(weekStart('2026-11-29')).toBe('2026-11-29')
  const g = groupQueue([
    { id: 'a', employee_id: 'x', project_id: 'p', project_name: 'P', work_date: '2026-12-01', minutes: 60, note: null },
    {
      id: 'b',
      employee_id: 'x',
      project_id: 'p',
      project_name: 'P',
      work_date: '2026-11-30',
      minutes: 120,
      note: null,
    },
    { id: 'c', employee_id: 'x', project_id: 'p', project_name: 'P', work_date: '2026-11-25', minutes: 30, note: null },
  ])
  expect(g.map((x) => [x.week, x.minutes, x.entries.map((e) => e.id).join()])).toEqual([
    ['2026-11-22', 30, 'c'],
    ['2026-11-29', 180, 'b,a'],
  ])
  expect([budgetPct(720, 1000), budgetPct(410, 380), budgetPct(5, null)]).toEqual([72, 100, null])
  expect([daysUntil('2026-12-10', '2026-12-06'), daysUntil('2026-12-01', '2026-12-06')]).toEqual([4, -5])
  expect(overallUtilization(UTIL)).toBe(75)
})

test('HR: KPIs, projects with budget + health, overdue due date, utilization by department, review queue', async () => {
  const { f } = setup()
  const table = await screen.findByRole('table')
  const rokn = within(table).getByText('تطبيق «رُكن» للتجارة').closest('tr')!
  expect(within(rokn).getByText('720 من 1,000 س')).toBeInTheDocument()
  expect(within(rokn).getByText('6 أعضاء')).toBeInTheDocument()
  expect(within(rokn).getByText('ماشي كويس')).toBeInTheDocument()
  const pos = within(table).getByText('نظام نقاط البيع').closest('tr')!
  expect(within(pos).getByText('اتأخر 5 أيام')).toBeInTheDocument()
  expect(within(pos).getByText('عدّى الميزانية')).toBeInTheDocument()
  expect(screen.getByText('1 في خطر')).toBeInTheDocument()
  expect(await screen.findByText('75%')).toBeInTheDocument()
  expect(screen.getByText('من 800 ساعة حضور')).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'الموبايل' })).toHaveAttribute('aria-valuenow', '88')
  expect(await screen.findByText('أحمد سمير')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'مشروع جديد' })).toBeInTheDocument()
  expect(f.calls.find((c) => c.rpc === 'project_summary')?.args[0]).toEqual({ p_month: `${today.slice(0, 7)}-01` })
})

test('review: approve the week → decide_timesheets with the entries; reject needs a reason', async () => {
  const user = userEvent.setup()
  const { f } = setup(hrSession, (f) =>
    f.rpc('decide_timesheets', { data: { decided: ['q1', 'q2'], skipped: [] }, error: null }),
  )
  await user.click(await screen.findByRole('button', { name: 'مراجعة' }))
  const dialog = await screen.findByRole('dialog', { name: 'تايم شيت أحمد سمير' })
  expect(within(dialog).getByText('API')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'رفض المحدد' }))
  const confirm = await screen.findByRole('dialog', { name: 'رفض التايم شيت' })
  const rejectBtn = within(confirm).getAllByRole('button', { name: 'رفض المحدد' }).at(-1)!
  expect(rejectBtn).toBeDisabled()
  await user.click(within(confirm).getByRole('button', { name: 'إلغاء' }))
  await user.click(within(dialog).getByRole('button', { name: 'اعتماد (2)' }))
  await waitFor(() => expect(f.calls.some((c) => c.rpc === 'decide_timesheets')).toBe(true))
  expect(f.calls.find((c) => c.rpc === 'decide_timesheets')?.args[0]).toEqual({
    p_entries: ['q1', 'q2'],
    p_approve: true,
    p_note: null,
  })
})

test('new project: name required → insert with the tenant, then members tab', async () => {
  const user = userEvent.setup()
  const { f } = setup(hrSession, (f) => f.table('projects', { data: { id: 'p-new' }, error: null }))
  await user.click(await screen.findByRole('button', { name: 'مشروع جديد' }))
  const dialog = await screen.findByRole('dialog', { name: 'مشروع جديد' })
  await user.click(within(dialog).getByRole('button', { name: 'إنشاء المشروع' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('اكتب اسم المشروع')
  await user.type(within(dialog).getByLabelText('اسم المشروع'), 'بوابة العملاء')
  await user.type(within(dialog).getByLabelText('ميزانية الساعات'), '300')
  await user.click(within(dialog).getByRole('button', { name: 'إنشاء المشروع' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'projects' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'projects' && c.op === 'insert')?.args[0]).toMatchObject({
    name: 'بوابة العملاء',
    hours_budget: 300,
    status: 'active',
    tenant_id: 't1',
  })
  expect(await within(dialog).findByRole('radio', { name: 'الأعضاء', checked: true })).toBeInTheDocument()
})

test('executive: read-only — no new project button, utilization visible, review is view-only', async () => {
  const user = userEvent.setup()
  setup(execSession)
  await screen.findByRole('table')
  expect(screen.queryByRole('button', { name: 'مشروع جديد' })).not.toBeInTheDocument()
  expect(await screen.findByText('الاستغلال حسب القسم')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'عرض' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).queryByRole('button', { name: /اعتماد/ })).not.toBeInTheDocument()
})

test('English: health, overdue and members wording', async () => {
  setLang('en')
  setup()
  const table = await screen.findByRole('table')
  expect(within(table).getByText('5 days late')).toBeInTheDocument()
  expect(within(table).getByText('Over budget')).toBeInTheDocument()
  expect(within(table).getByText('6 members')).toBeInTheDocument()
})
