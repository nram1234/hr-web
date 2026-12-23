import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { hrSession, renderWithProviders, setLang } from '@/test/utils'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import ReportsPage from './ReportsPage'
import { excelRows, normalise, REPORTS, weekdayName, type Filters } from './defs'

const F: Filters = { month: '2026-11', department: null, workType: null }
const t = i18n.t.bind(i18n)
const dow = (sun: number, mon = 0) => [sun, mon, 0, 0, 0, 0, 0]

const LATENESS = [
  {
    employee_id: 'e1',
    full_name_ar: 'منى خالد',
    full_name_en: 'Mona Khaled',
    department_id: 'ops',
    department_ar: 'العمليات',
    department_en: 'Operations',
    late_days: 6,
    late_minutes: 70,
    absent_days: 2,
    early_leave_minutes: 0,
    late_by_dow: dow(49, 21),
  },
  {
    employee_id: 'e2',
    full_name_ar: 'عمر طارق',
    full_name_en: 'Omar Tarek',
    department_id: 'ops',
    department_ar: 'العمليات',
    department_en: 'Operations',
    late_days: 2,
    late_minutes: 26,
    absent_days: 7,
    early_leave_minutes: 10,
    late_by_dow: dow(18, 8),
  },
  {
    employee_id: 'e3',
    full_name_ar: 'أحمد سمير',
    full_name_en: 'Ahmed Samir',
    department_id: 'mob',
    department_ar: 'الموبايل',
    department_en: 'Mobile',
    late_days: 1,
    late_minutes: 14,
    absent_days: 1,
    early_leave_minutes: 0,
    late_by_dow: dow(0, 14),
  },
]

function setup(path = '/hr/reports?r=lateness&month=2026-11', before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.rpc('report_lateness_absence', { data: LATENESS, error: null })
  f.table('branches', { data: [], error: null })
  f.table('departments', { data: [{ id: 'ops', name_ar: 'العمليات', name_en: 'Operations' }], error: null })
  before?.(f)
  const r = renderWithProviders(<ReportsPage />, {
    session: hrSession,
    path,
    routes: [{ path: '/hr/reports', element: <ReportsPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('defs: lateness chart per department (minutes per employee, absences), insight with the peak weekday', () => {
  const rows = normalise('lateness', LATENESS, 'ar', t, F)
  const chart = REPORTS.lateness.chart(rows, t, 'ar')
  expect(chart.rows.map((r) => [r.label, ...r.values])).toEqual([
    ['العمليات', 48, 9],
    ['الموبايل', 14, 1],
  ])
  expect(chart.rows[0]!.text).toBe('48 د · 9 يوم')
  expect(REPORTS.lateness.insight(rows, t, 'ar')).toBe(
    `العمليات أعلى قسم في التأخير، و70% منه يوم ${weekdayName(0, 'ar')}. ممكن تجرّبوا فترة سماح أطول للوردية دي.`,
  )
  expect(weekdayName(0, 'en')).toBe('Sunday')
})

test('defs: Excel rows keep numbers, translate headers and bands; salaries filter by department; turnover insight', () => {
  const rows = normalise('lateness', LATENESS, 'ar', t, F)
  const x = excelRows(REPORTS.lateness, rows, t, 'ar')
  expect(x[0]).toEqual(['الموظف', 'القسم', 'أيام تأخير', 'دقائق التأخير', 'غياب', 'انصراف مبكر (د)'])
  expect(x[1]).toEqual(['منى خالد', 'العمليات', 6, 70, 2, 0])
  const ev = excelRows(
    REPORTS.evaluations,
    normalise('evaluations', [{ full_name_ar: 'أ', final_total: 87, band: 'excellent' }], 'ar', t, F),
    t,
    'ar',
  )
  expect(ev[1]).toEqual(['أ', 'بدون قسم', 87, 'ممتاز'])
  const pay = [
    {
      department_id: 'a',
      name_ar: 'الموبايل',
      name_en: 'Mobile',
      employees: 6,
      gross: 100,
      overtime_pay: 0,
      deductions: 0,
      adjustments: 0,
      net: 300,
      currency: 'EGP',
    },
    {
      department_id: 'b',
      name_ar: 'المبيعات',
      name_en: 'Sales',
      employees: 4,
      gross: 100,
      overtime_pay: 0,
      deductions: 0,
      adjustments: 0,
      net: 100,
      currency: 'EGP',
    },
  ]
  expect(normalise('salaries', pay, 'ar', t, { ...F, department: 'b' }).map((r) => r._dept)).toEqual(['المبيعات'])
  expect(REPORTS.salaries.insight(normalise('salaries', pay, 'ar', t, F), t, 'ar')).toBe(
    'إجمالي صافي المرتبات 400 EGP · الموبايل أكبر قسم (75%).',
  )
  const turnover = [
    { period_month: '2026-10-01', headcount_start: 20, joined: 1, left_count: 0, headcount_end: 21 },
    { period_month: '2026-11-01', headcount_start: 21, joined: 0, left_count: 2, headcount_end: 19 },
  ]
  expect(REPORTS.turnover.insight(turnover, t, 'ar')).toBe('معدل الدوران آخر 12 شهر 9.9% · دخل 1 ومشي 2.')
})

test('page: report list, filters in the URL → RPC args, chart + insight + table', async () => {
  const user = userEvent.setup()
  const { f, router } = setup()
  expect(screen.getByRole('button', { name: /التأخير والغياب/, pressed: true })).toBeInTheDocument()
  expect(await screen.findByText('48 د · 9 يوم')).toBeInTheDocument()
  expect(screen.getByText(/العمليات أعلى قسم في التأخير/)).toBeInTheDocument()
  const table = screen.getByRole('table', { name: 'التأخير والغياب' })
  expect(within(table).getByText('منى خالد')).toBeInTheDocument()
  expect(f.calls.find((c) => c.rpc === 'report_lateness_absence')?.args[0]).toEqual({
    p_month: '2026-11-01',
    p_department: undefined,
    p_work_type: undefined,
  })
  await user.selectOptions(await screen.findByLabelText('القسم'), 'ops')
  await waitFor(() => expect(router.state.location.search).toContain('dep=ops'))
  await waitFor(() =>
    expect(f.calls.filter((c) => c.rpc === 'report_lateness_absence').at(-1)?.args[0]).toMatchObject({
      p_department: 'ops',
    }),
  )
})

test('page: switching to salaries hides the work-type filter and shows the empty run hint', async () => {
  const user = userEvent.setup()
  setup('/hr/reports?r=lateness&month=2026-11', (f) => f.rpc('payroll_department_totals', { data: [], error: null }))
  await screen.findByText('48 د · 9 يوم')
  await user.click(screen.getByRole('button', { name: /المرتبات/ }))
  expect(await screen.findByText('مفيش مسير مرتبات معتمد للشهر ده')).toBeInTheDocument()
  expect(screen.queryByLabelText('نوع العمل')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'تصدير Excel' })).toBeDisabled()
})

test('salary report: currencies are never added together', () => {
  setLang('ar')
  const row = (name_ar: string, net: number, currency: string) => ({ name_ar, name_en: null, net, currency })
  const def = REPORTS.salaries
  const one = [row('الموبايل', 30000, 'EGP'), row('التصميم', 10000, 'EGP')]
  expect(def.chart(one, t, 'ar').rows[0]).toEqual({ label: 'الموبايل', values: [30000], text: '30,000' })
  const two = [...one, row('الموبايل', 1000, 'USD')]
  expect(def.chart(two, t, 'ar').rows).toEqual([
    { label: 'الموبايل · USD', values: [100], text: '1,000 USD · 100%' },
    { label: 'الموبايل · EGP', values: [75], text: '30,000 EGP · 75%' },
    { label: 'التصميم · EGP', values: [25], text: '10,000 EGP · 25%' },
  ])
  expect(def.insight(two, t, 'ar')).toMatch(/40,000 EGP.*75%.*1,000 USD.*100%/)
  expect(excelRows(def, two, t, 'ar')[3]!.at(-1)).toBe('USD')
})
