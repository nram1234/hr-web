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
import HrEvaluationsPage from './HrEvaluationsPage'
import { barHeights, bandOf, nextAction, periodFor, stepStates, weightsTotal } from './logic'

const execSession: AppSession = { ...hrSession, userId: 'u-x', employeeId: 'e-x', roles: ['employee', 'executive'] }

const CYCLE = {
  id: 'cy1',
  type: 'monthly',
  name: null,
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  stage: 'manager',
  weights: { projects: 40, kpis: 25, discipline: 20, behavior: 15 },
  deadlines: { self: '2026-12-02', manager: '2026-12-05', calibration: '2026-12-07' },
  opened_at: '2026-11-25T08:00:00Z',
  published_at: null,
}
const PROGRESS = {
  cycle: CYCLE,
  participants: 168,
  self: { done: 152, total: 168 },
  manager: { done: 107, total: 168 },
  results: 0,
  source: 'manager',
  average: 81.2,
  distribution: [
    { range: '<60', count: 4 },
    { range: '60-69', count: 11 },
    { range: '70-79', count: 34 },
    { range: '80-89', count: 42 },
    { range: '90+', count: 16 },
  ],
  managers: [
    {
      manager_id: 'm1',
      name_ar: 'طارق سعيد',
      name_en: 'Tarek Saeed',
      department_ar: 'المبيعات',
      department_en: 'Sales',
      team: 18,
      done: 4,
      average: 76,
      overdue: true,
    },
    {
      manager_id: 'm2',
      name_ar: 'ريم حسن',
      name_en: 'Reem Hassan',
      department_ar: 'التصميم',
      department_en: 'Design',
      team: 5,
      done: 5,
      average: 81,
      overdue: false,
    },
  ],
}
const PEOPLE = [
  {
    employee_id: 'e1',
    full_name_ar: 'أحمد سمير',
    full_name_en: 'Ahmed Samir',
    department_ar: 'الموبايل',
    department_en: 'Mobile',
    manager_name_ar: 'محمد علي',
    manager_name_en: 'Mohamed Ali',
    self_total: 85,
    manager_total: 79,
    final_total: null,
    calibrated_from: null,
    band: null,
    published: false,
  },
]
const CRITERIA = [
  {
    id: 'c1',
    name_ar: 'أداء المشاريع',
    name_en: null,
    criteria_group: 'projects',
    weight: 100,
    kind: 'auto',
    sort_order: 1,
    active: true,
  },
  {
    id: 'c2',
    name_ar: 'KPIs',
    name_en: null,
    criteria_group: 'kpis',
    weight: 100,
    kind: 'manual',
    sort_order: 2,
    active: true,
  },
]

function setup(session = hrSession, before?: (f: FakeSupabase) => void, cycles: unknown[] = [CYCLE]) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('evaluation_cycles', { data: cycles, error: null })
  f.rpc('evaluation_cycle_progress', { data: PROGRESS, error: null })
  f.rpc('evaluation_cycle_people', { data: PEOPLE, error: null })
  f.table('evaluation_criteria', { data: CRITERIA, error: null })
  before?.(f)
  const r = renderWithProviders(<HrEvaluationsPage />, {
    session,
    path: '/hr/evaluations',
    routes: [{ path: '/hr/evaluations', element: <HrEvaluationsPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('logic: stepper, next action, bands, period, weights, bar heights', () => {
  expect(stepStates('manager')).toEqual(['done', 'done', 'current', 'todo', 'todo'])
  expect(stepStates('published')).toEqual(['done', 'done', 'done', 'done', 'done'])
  expect([nextAction('self'), nextAction('calibration'), nextAction('closed')]).toEqual([
    'advance_manager',
    'publish',
    null,
  ])
  expect([bandOf(87), bandOf(79), bandOf(60), bandOf(59.9), bandOf(null)]).toEqual([
    'excellent',
    'good',
    'fair',
    'needs_improvement',
    null,
  ])
  expect(periodFor('monthly', '2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
  expect(periodFor('annual', '2026')).toEqual({ start: '2026-01-01', end: '2026-12-31' })
  expect(weightsTotal({ projects: 40, kpis: 25, discipline: 20, behavior: 15 })).toBe(100)
  expect(barHeights([0, 21, 42])).toEqual([4, 73, 146])
})

test('HR: subtitle with deadline, stepper counts, distribution, formula with auto tag, managers + results', async () => {
  setup()
  expect(await screen.findByText(/الدورة الشهرية · نوفمبر 2026 · بتقفل/)).toBeInTheDocument()
  expect(await screen.findByText('152 من 168 (90%)')).toBeInTheDocument()
  expect(screen.getByText('107 من 168 · جاري')).toBeInTheDocument()
  const current = screen.getByText('تقييم المدير').closest('li')!
  expect(current).toHaveAttribute('aria-current', 'step')
  expect(screen.getByText('107 من 168 اتقيّموا')).toBeInTheDocument()
  expect(screen.getByLabelText('80-89: 42')).toBeInTheDocument()
  expect(screen.getByText('40%')).toBeInTheDocument()
  expect(await screen.findByText('تلقائي')).toBeInTheDocument()
  const tarek = screen.getByText('طارق سعيد').closest('tr')!
  expect(within(tarek).getByText('المبيعات · 18')).toBeInTheDocument()
  expect(within(tarek).getByRole('button', { name: 'تذكير' })).toBeInTheDocument()
  expect(within(screen.getByText('ريم حسن').closest('tr')!).getByText('خلص')).toBeInTheDocument()
  const ahmed = (await screen.findByText('أحمد سمير')).closest('tr')!
  expect(within(ahmed).getByText('79')).toBeInTheDocument()
  expect(within(ahmed).getByText('لسه')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'ابدأ المعايرة' })).toBeInTheDocument()
})

test('advance: confirm → advance_evaluation_cycle; remind one manager → remind_evaluators', async () => {
  const user = userEvent.setup()
  const { f } = setup(hrSession, (f) => {
    f.rpc('advance_evaluation_cycle', { data: 'calibration', error: null })
    f.rpc('remind_evaluators', { data: 1, error: null })
  })
  await user.click(await screen.findByRole('button', { name: 'ابدأ المعايرة' }))
  const dialog = await screen.findByRole('dialog', { name: 'ابدأ المعايرة' })
  expect(within(dialog).getByText(/هتتحسب النتائج المبدئية/)).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'تأكيد' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'advance_evaluation_cycle')?.args[0]).toEqual({ p_cycle: 'cy1' }),
  )
  await user.click(within(screen.getByText('طارق سعيد').closest('tr')!).getByRole('button', { name: 'تذكير' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'remind_evaluators')?.args[0]).toEqual({ p_cycle: 'cy1', p_manager: 'm1' }),
  )
})

test('calibration stage: calibrate a result (0–100) → calibrate_result', async () => {
  const user = userEvent.setup()
  const cal = { ...CYCLE, stage: 'calibration' }
  const { f } = setup(
    hrSession,
    (f) => {
      f.rpc('evaluation_cycle_progress', { data: { ...PROGRESS, cycle: cal }, error: null })
      f.rpc('calibrate_result', { data: {}, error: null })
    },
    [cal],
  )
  expect(await screen.findByRole('button', { name: 'انشر النتائج' })).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'معايرة' }))
  const dialog = await screen.findByRole('dialog', { name: 'معايرة نتيجة أحمد سمير' })
  const input = within(dialog).getByLabelText('الدرجة النهائية (0–100)')
  await user.clear(input)
  await user.type(input, '120')
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('الدرجة لازم تكون من 0 لـ 100')
  await user.clear(input)
  await user.type(input, '82')
  await user.click(within(dialog).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'calibrate_result')?.args[0]).toEqual({
      p_cycle: 'cy1',
      p_employee: 'e1',
      p_final_total: 82,
      p_note: undefined,
    }),
  )
})

test('open a monthly cycle → open_evaluation_cycle with the month and deadlines', async () => {
  const user = userEvent.setup()
  const { f } = setup(
    hrSession,
    (f) =>
      f.rpc('open_evaluation_cycle', { data: { cycle_id: 'cy2', self_forms: 19, manager_forms: 15 }, error: null }),
    [],
  )
  expect(await screen.findByText('مفيش دورات تقييم لسه')).toBeInTheDocument()
  await user.click(screen.getAllByRole('button', { name: 'فتح دورة جديدة' })[0]!)
  const dialog = await screen.findByRole('dialog', { name: 'فتح دورة تقييم' })
  const month = within(dialog).getByLabelText('الشهر')
  await user.clear(month)
  await user.type(month, '2026-12')
  await user.type(within(dialog).getByLabelText('آخر موعد لتقييم المدير'), '2027-01-05')
  await user.click(within(dialog).getByRole('button', { name: 'فتح دورة جديدة' }))
  await waitFor(() =>
    expect(f.calls.find((c) => c.rpc === 'open_evaluation_cycle')?.args[0]).toEqual({
      p_type: 'monthly',
      p_period_start: '2026-12-01',
      p_period_end: '2026-12-31',
      p_name: undefined,
      p_deadlines: { manager: '2027-01-05' },
    }),
  )
})

test('executive: read-only — no open/advance/remind/calibrate, formula not editable', async () => {
  setup(execSession)
  await screen.findByText('طارق سعيد')
  expect(screen.queryByRole('button', { name: 'فتح دورة جديدة' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'ابدأ المعايرة' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'تذكير' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'تعديل' })).not.toBeInTheDocument()
  expect(screen.getByText('المعادلة')).toBeInTheDocument()
  expect(within(screen.getByText('طارق سعيد').closest('tr')!).getByText('متأخر')).toBeInTheDocument()
})
