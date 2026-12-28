import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { hrSession, renderWithProviders, setLang } from '@/test/utils'
import type { AppSession } from '@/lib/auth'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import { toast } from '@/components/Toast'
import PayrollPage from './PayrollPage'
import { currentCompensation, deductionsOf, totalsByCurrency } from './logic'
import type { Compensation, Payslip } from './api'

const execSession: AppSession = { ...hrSession, userId: 'u-x', employeeId: 'e-x', roles: ['employee', 'executive'] }

const slip = (o: Partial<Payslip>): Payslip => ({
  id: 's1',
  run_id: 'r1',
  employee_id: 'e1',
  department_id: 'd1',
  currency: 'EGP',
  base_salary: 9000,
  allowances: 1500,
  gross: 10500,
  overtime_minutes: 120,
  overtime_pay: 131.25,
  absent_days: 1,
  absence_deduction: 350,
  late_minutes: 30,
  late_deduction: 21.88,
  unpaid_leave_days: 2,
  unpaid_leave_deduction: 700,
  adjustments: 0,
  adjustment_note: null,
  net: 9559.37,
  ...o,
})
const RUN = {
  id: 'r1',
  period_month: '2026-11-01',
  status: 'draft',
  currency: 'EGP',
  generated_at: '2026-12-01T08:00:00Z',
  approved_at: null,
  published_at: null,
}
const PEOPLE = [
  {
    id: 'e1',
    full_name_ar: 'أحمد سمير',
    full_name_en: 'Ahmed Samir',
    job_title: 'Flutter Developer',
    department_id: 'd1',
    manager_id: null,
    status: 'active',
  },
  {
    id: 'e2',
    full_name_ar: 'سارة محمود',
    full_name_en: 'Sara Mahmoud',
    job_title: 'QA Engineer',
    department_id: 'd1',
    manager_id: null,
    status: 'active',
  },
]
const comp = (o: Partial<Compensation>): Compensation => ({
  id: 'c1',
  employee_id: 'e1',
  effective_from: '2026-01-01',
  base_salary: 21000,
  housing_allowance: 2500,
  transport_allowance: 1000,
  other_allowance: 0,
  currency: 'EGP',
  note: null,
  ...o,
})

function setup(path = '/hr/payroll?month=2026-11', session = hrSession, before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('payroll_runs', { data: RUN, error: null })
  f.table('payslips', { data: [slip({})], error: null })
  f.table('employee_directory', { data: PEOPLE, error: null })
  f.table('branches', { data: [], error: null })
  f.table('departments', { data: [{ id: 'd1', name_ar: 'الموبايل', name_en: 'Mobile' }], error: null })
  f.rpc('payroll_department_totals', {
    data: [
      {
        department_id: 'd1',
        name_ar: 'الموبايل',
        name_en: 'Mobile',
        employees: 6,
        gross: 120000,
        overtime_pay: 800,
        deductions: 1500,
        adjustments: 0,
        net: 119300,
        run_status: 'approved',
        currency: 'EGP',
      },
    ],
    error: null,
  })
  f.table('employee_compensation', {
    data: [comp({}), comp({ id: 'c0', effective_from: '2022-03-01', base_salary: 18000, note: null })],
    error: null,
  })
  before?.(f)
  const r = renderWithProviders(<PayrollPage />, {
    session,
    path,
    routes: [{ path: '/hr/payroll', element: <PayrollPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('logic: deductions, totals, compensation in effect on a date', () => {
  expect(deductionsOf(slip({}))).toBe(1071.88)
  expect(
    totalsByCurrency([
      slip({}),
      slip({
        id: 's2',
        net: 6500,
        gross: 6000,
        overtime_pay: 0,
        absence_deduction: 0,
        late_deduction: 0,
        unpaid_leave_deduction: 0,
        adjustments: 500,
      }),
    ]),
  ).toEqual([
    {
      currency: 'EGP',
      people: 2,
      gross: 16500,
      overtime: 131.25,
      deductions: 1071.88,
      adjustments: 500,
      net: 16059.37,
    },
  ])
  const m = currentCompensation(
    [
      comp({}),
      comp({ id: 'c0', effective_from: '2022-03-01', base_salary: 18000 }),
      comp({ id: 'c9', effective_from: '2027-01-01', base_salary: 30000 }),
    ],
    '2026-12-06',
  )
  expect(m.get('e1')?.base_salary).toBe(21000)
})

test('HR run: status, KPIs, payslip row; open payslip → breakdown; adjust needs a reason → adjust_payslip', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/payroll?month=2026-11', hrSession, (f) => f.rpc('adjust_payslip', { data: {}, error: null }))
  expect(await screen.findByText('مسودة')).toBeInTheDocument()
  const table = await screen.findByRole('table', { name: /قسائم/ })
  const row = within(table).getByText('أحمد سمير').closest('tr')!
  expect(within(row).getByText('10,500')).toBeInTheDocument()
  expect(within(row).getByText('−1,071.88')).toBeInTheDocument()
  expect(within(row).getByText('9,559.37')).toBeInTheDocument()
  await user.click(within(row).getByRole('button', { name: 'أحمد سمير' }))
  const dialog = await screen.findByRole('dialog', { name: 'قسيمة أحمد سمير' })
  expect(within(dialog).getByText('خصم غياب (1 يوم)')).toBeInTheDocument()
  expect(within(dialog).getByText('إضافي (2 س)')).toBeInTheDocument()
  await user.type(within(dialog).getByLabelText('المبلغ (+ / −)'), '500')
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('لازم تكتب السبب')
  await user.type(within(dialog).getByLabelText('السبب'), 'مكافأة')
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'adjust_payslip')?.args[0]).toEqual({
      p_payslip: 's1',
      p_amount: 500,
      p_note: 'مكافأة',
    }),
  )
})

test('HR run: approve with confirmation → set_payroll_run_status', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/payroll?month=2026-11', hrSession, (f) =>
    f.rpc('set_payroll_run_status', { data: {}, error: null }),
  )
  await user.click(await screen.findByRole('button', { name: 'اعتماد المسير' }))
  const dialog = await screen.findByRole('dialog', { name: 'اعتماد المسير' })
  expect(within(dialog).getByText(/1 قسيمة · صافي 9,559.37 EGP/)).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'set_payroll_run_status')?.args[0]).toEqual({
      p_run: 'r1',
      p_status: 'approved',
    }),
  )
})

test('HR base pay: current pay per person, missing pay flagged, new record → insert', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/payroll?tab=compensation', hrSession, (f) =>
    f.table('employee_compensation', { data: [comp({})], error: null }, { data: null, error: null }),
  )
  const table = await screen.findByRole('table', { name: 'الرواتب الأساسية' })
  const ahmed = within(table).getByText('أحمد سمير').closest('tr')!
  expect(within(ahmed).getByText('24,500 EGP')).toBeInTheDocument()
  expect(screen.getByText(/1 موظف مالهمش راتب أساسي/)).toBeInTheDocument()
  const sara = within(table).getByText('سارة محمود').closest('tr')!
  await user.click(within(sara).getByRole('button', { name: 'تحديد الراتب' }))
  const dialog = await screen.findByRole('dialog', { name: 'راتب سارة محمود' })
  await user.type(within(dialog).getByLabelText('الأساسي'), '15000')
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'employee_compensation' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'employee_compensation' && c.op === 'insert')?.args[0]).toMatchObject({
    employee_id: 'e2',
    base_salary: 15000,
    currency: 'EGP',
    tenant_id: 't1',
  })
})

test('executive: department totals only — no tabs, no payslips or base pay queried', async () => {
  const { f } = setup('/hr/payroll?month=2026-11&tab=compensation', execSession)
  const table = await screen.findByRole('table', { name: 'الإجمالي حسب القسم' })
  expect(within(table).getByText('119,300')).toBeInTheDocument()
  expect(screen.queryByRole('radio', { name: 'الرواتب الأساسية' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /اعتماد|توليد/ })).not.toBeInTheDocument()
  expect(f.calls.some((c) => c.table === 'payslips' || c.table === 'employee_compensation')).toBe(false)
})

test('adjustment that makes the net negative: shows the result, warns, saves only on a second confirmation', async () => {
  const user = userEvent.setup()
  const { f } = setup(undefined, hrSession, (f) => f.rpc('adjust_payslip', { data: {}, error: null }))
  await user.click(await screen.findByRole('button', { name: 'أحمد سمير' }))
  const dialog = await screen.findByRole('dialog')
  const amount = within(dialog).getByLabelText('المبلغ (+ / −)')
  await user.type(amount, '-20000')
  await user.type(within(dialog).getByLabelText('السبب'), 'سلفة')
  expect(within(dialog).getByText('−10,440.63')).toBeInTheDocument()
  const sent = () => f.calls.filter((c) => c.rpc === 'adjust_payslip')
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('الصافي هيبقى بالسالب')
  expect(sent()).toHaveLength(0)
  await user.type(amount, '0') // a different amount needs its own confirmation
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(sent()).toHaveLength(0)
  await user.click(within(dialog).getByRole('button', { name: 'احفظ رغم إنه بالسالب' }))
  await waitFor(() => expect(sent()).toHaveLength(1))
  expect(sent()[0]!.args[0]).toMatchObject({ p_amount: -200000 })
})

test('a payslip of someone who left shows their name', async () => {
  setup(undefined, hrSession, (f) => {
    f.table('payslips', { data: [slip({}), slip({ id: 's2', employee_id: 'gone' })], error: null })
    f.table('employees', { data: [{ id: 'gone', full_name_ar: 'كريم فؤاد', full_name_en: null }], error: null })
  })
  expect(await screen.findByRole('button', { name: 'كريم فؤاد' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'أحمد سمير' })).toBeInTheDocument()
})

test('two currencies: KPIs, payslips and the approval text keep them apart', async () => {
  const user = userEvent.setup()
  setup(undefined, hrSession, (f) =>
    f.table('payslips', {
      data: [
        slip({ id: 's9', employee_id: 'e2', currency: 'USD', gross: 1000, net: 900 }),
        slip({}),
        slip({ id: 's3', employee_id: 'e3', net: 440.63 }),
      ],
      error: null,
    }),
  )
  await screen.findByRole('table', { name: /قسائم/ })
  expect(screen.getByText('2 موظف · EGP')).toBeInTheDocument()
  expect(screen.getByText('1 موظف · USD')).toBeInTheDocument()
  expect(screen.getByText('900 USD')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'اعتماد المسير' }))
  expect(await screen.findByText(/3 قسيمة · صافي 10,000 EGP \+ 900 USD/)).toBeInTheDocument()
})

test('department totals: one row per currency, share within its currency', async () => {
  const row = { department_id: 'd1', name_ar: 'الموبايل', name_en: 'Mobile', overtime_pay: 0, deductions: 0 }
  const base = { ...row, adjustments: 0, run_status: 'approved' }
  setup('/hr/payroll?month=2026-11&tab=departments', hrSession, (f) =>
    f.rpc('payroll_department_totals', {
      data: [
        { ...base, employees: 3, gross: 30000, net: 30000, currency: 'EGP' },
        { ...base, department_id: 'd2', name_ar: 'التصميم', employees: 1, gross: 10000, net: 10000, currency: 'EGP' },
        { ...base, employees: 1, gross: 1000, net: 1000, currency: 'USD' },
      ],
      error: null,
    }),
  )
  const table = await screen.findByRole('table', { name: 'الإجمالي حسب القسم' })
  expect(within(table).getAllByText('الموبايل')).toHaveLength(2)
  expect(within(table).getByText('75% EGP')).toBeInTheDocument()
  expect(within(table).getByText('100% USD')).toBeInTheDocument()
  expect(screen.getByText('4 موظف · EGP')).toBeInTheDocument()
})

test('generating a month that has not started: the reason is shown', async () => {
  const user = userEvent.setup()
  setup(undefined, hrSession, (f) =>
    f.rpc('generate_payroll_run', { data: null, error: { code: '22023', message: 'future_month' } }),
  )
  const error = vi.spyOn(toast, 'error').mockImplementation(() => 0)
  await user.click(await screen.findByRole('button', { name: 'إعادة الحساب' }))
  await waitFor(() => expect(error).toHaveBeenCalledWith('مينفعش تولّد مرتبات شهر لسه مجاش'))
  error.mockRestore()
})

test('published run: reopening needs a reason and sends it; nothing else is offered', async () => {
  const user = userEvent.setup()
  const { f } = setup(undefined, hrSession, (f) => {
    f.table('payroll_runs', { data: { ...RUN, status: 'published' }, error: null })
    f.rpc('set_payroll_run_status', { data: {}, error: null })
  })
  await user.click(await screen.findByRole('button', { name: 'إعادة فتح للتصحيح' }))
  expect(screen.queryByRole('button', { name: 'إعادة الحساب' })).not.toBeInTheDocument()
  const dialog = await screen.findByRole('dialog', { name: 'إعادة فتح المسير' })
  expect(within(dialog).getByText(/هتختفي من عند الموظفين/)).toBeInTheDocument()
  const confirm = within(dialog).getByRole('button', { name: 'تأكيد' })
  expect(confirm).toBeDisabled()
  await user.type(within(dialog).getByLabelText(/السبب/), '   ')
  expect(confirm).toBeDisabled()
  await user.type(within(dialog).getByLabelText(/السبب/), 'غلطة في الإضافي')
  await user.click(confirm)
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'set_payroll_run_status')?.args[0]).toEqual({
      p_run: 'r1',
      p_status: 'draft',
      p_reason: 'غلطة في الإضافي',
    }),
  )
})

test('corrections after publishing: reason, date and who reopened', async () => {
  setup(undefined, hrSession, (f) =>
    f.table('payroll_run_reopenings', {
      data: [{ id: 'o1', reason: 'إضافي ناقص', reopened_by: 'e2', reopened_at: '2026-12-10T09:00:00Z' }],
      error: null,
    }),
  )
  const list = await screen.findByRole('list', { name: 'التصحيحات بعد النشر' })
  expect(within(list).getByText('إضافي ناقص')).toBeInTheDocument()
  expect(within(list).getByText(/سارة محمود/)).toBeInTheDocument()
})

test('own pay: HR sees their salary and payslip but gets no form to change them', async () => {
  const user = userEvent.setup()
  const me = { ...hrSession, employeeId: 'e1' }
  const first = setup('/hr/payroll?tab=compensation', me)
  const table = await screen.findByRole('table', { name: 'الرواتب الأساسية' })
  const row = within(table).getByText('أحمد سمير').closest('tr')!
  await user.click(within(row).getByRole('button', { name: 'عرض' }))
  let dialog = await screen.findByRole('dialog', { name: 'راتب أحمد سمير' })
  expect(within(dialog).getByText(/مرتبك بيعدّله/)).toBeInTheDocument()
  expect(within(dialog).queryByLabelText('الأساسي')).not.toBeInTheDocument()
  first.unmount()
  setup(undefined, me)
  await user.click(await screen.findByRole('button', { name: 'أحمد سمير' }))
  dialog = await screen.findByRole('dialog', { name: 'قسيمة أحمد سمير' })
  expect(within(dialog).getByText(/مرتبك بيعدّله/)).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: 'حفظ التغييرات' })).not.toBeInTheDocument()
})

test('salaries tab: only people without one, from the overview link and the button', async () => {
  const { router } = setup('/hr/payroll?tab=compensation&missing=1', hrSession, (f) =>
    f.table('employee_compensation', { data: [comp({})], error: null }),
  )
  const table = await screen.findByRole('table')
  expect(within(table).getByText('سارة محمود')).toBeInTheDocument()
  expect(within(table).queryByText('أحمد سمير')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'اعرض الكل' }))
  expect(await within(table).findByText('أحمد سمير')).toBeInTheDocument()
  expect(router.state.location.search).toBe('?tab=compensation')
})
