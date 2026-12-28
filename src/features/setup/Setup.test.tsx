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
import SetupPage from './SetupPage'
import { SetupNotice } from './SetupNotice'
import { daysOk, LEAVE_PRESETS, setupSteps, withDays, type SetupCounts } from './api'
import { leaveTypeErrors } from '@/features/settings/policies'

const empty: SetupCounts = { site: 0, shift: 0, departments: 0, leaveTypes: 0, holidays: 0, employees: 1 }
const ready: SetupCounts = { site: 1, shift: 1, departments: 0, leaveTypes: 8, holidays: 3, employees: 2 }
const exec = { ...hrSession, roles: ['employee', 'executive'] as (typeof hrSession)['roles'] }

function setup(c: SetupCounts, session = hrSession, types: { code: string }[] = []) {
  const f = createFakeSupabase()
  fake.current = f
  const n = (count: number, data: unknown = null) => ({ data, error: null, count })
  f.table('sites', n(c.site))
  f.table('shifts', n(c.shift))
  f.table('departments', n(c.departments))
  f.table('leave_types', n(c.leaveTypes, types))
  f.table('holidays', n(c.holidays))
  f.table('employees', n(c.employees))
  const r = renderWithProviders(<SetupPage />, {
    session,
    path: '/hr/setup',
    routes: [
      { path: '/hr/setup', element: <SetupPage /> },
      { path: '/hr', element: <p>overview</p> },
      { path: '/n', element: <SetupNotice /> },
    ],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('progress: departments are optional, the admin alone is not a team', () => {
  expect(setupSteps(empty)).toMatchObject({ done: 0, total: 5, ready: false })
  expect(setupSteps(ready)).toMatchObject({ done: 5, total: 5, ready: true })
  expect(setupSteps({ ...ready, holidays: 0 }).steps.filter((s) => !s.done && !s.optional)).toHaveLength(1)
})

test('ready set: valid by the policy screen rules, no code twice', () => {
  const codes = LEAVE_PRESETS.map((p) => p.code)
  expect(new Set(codes).size).toBe(8)
  for (const p of LEAVE_PRESETS)
    expect(leaveTypeErrors({ ...p, id: null, active: true, sort_order: 1 }, [])).toEqual({})
})

test('changed days: a type taken in one go keeps its limit in step', () => {
  const by = (c: string) => LEAVE_PRESETS.find((p) => p.code === c)!
  expect(withDays(by('maternity'), 120)).toMatchObject({ accrual: { per_year: 120 }, max_days_per_request: 120 })
  expect(withDays(by('casual'), 7)).toMatchObject({ accrual: { per_year: 7 }, max_days_per_request: 2 })
  expect(withDays(by('annual'), 15).accrual).toMatchObject({ per_year: 15, daily: true })
  // zero days can't be a limit of zero (the database refuses it)
  expect(withDays(by('bereavement'), 0).max_days_per_request).toBeNull()
  expect(['21', '10.5', '0', '365'].every(daysOk)).toBe(true)
  expect(['', '-1', '366', '1e2', 'abc', '2.3'].some(daysOk)).toBe(false)
})

test('empty company: every step with its state and the place to do it', async () => {
  setup(empty)
  expect(await screen.findByRole('heading', { name: '0 من 5 خطوات أساسية خلصت' })).toBeInTheDocument()
  const items = screen.getAllByRole('listitem')
  expect(items).toHaveLength(6)
  expect(items[0]).toHaveTextContent('لسه')
  expect(items[2]).toHaveTextContent('اختياري')
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
    '/hr/settings?site=new',
    '/hr/settings?tab=shifts',
    '/hr/settings?tab=departments',
    '/hr/leaves?tab=holidays',
  ])
  await userEvent.click(screen.getByRole('button', { name: 'ابدأ — الموظفين' }))
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
})

test('leave set: review, leave one out, change days, add in one call; existing types are not sent', async () => {
  const { f } = setup(empty, hrSession, [{ code: 'sick' }])
  f.rpc('add_leave_types', { data: { added: 6, kept: 0 }, error: null })
  await userEvent.click(await screen.findByRole('button', { name: 'ابدأ — أنواع الإجازات' }))
  const d = await screen.findByRole('dialog')
  const sick = await within(d).findByRole('checkbox', { name: 'مرضية' })
  expect(sick).toBeDisabled()
  expect(within(d).getByText('موجود عندك، مش هيتغير')).toBeInTheDocument()
  await userEvent.click(within(d).getByRole('checkbox', { name: 'مأمورية' }))
  const m = within(d).getByRole('textbox', { name: 'أيام أمومة في السنة' })
  await userEvent.clear(m)
  expect(within(d).getByRole('button', { name: 'إضافة المختار (6)' })).toBeDisabled()
  await userEvent.type(m, '120')
  await userEvent.click(within(d).getByRole('button', { name: 'إضافة المختار (6)' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  const sent = f.calls.filter((c) => c.rpc === 'add_leave_types')
  expect(sent).toHaveLength(1)
  const types = (sent[0]!.args[0] as { p_types: { code: string; max_days_per_request: number | null }[] }).p_types
  expect(types.map((x) => x.code)).toEqual(['annual', 'casual', 'comp_off', 'unpaid', 'maternity', 'bereavement'])
  expect(types.find((x) => x.code === 'maternity')).toMatchObject({ max_days_per_request: 120 })
})

test('ready company: says so; the notice is gone', async () => {
  const { router } = setup(ready)
  expect(await screen.findByText(/الشركة جاهزة/)).toBeInTheDocument()
  await router.navigate('/n')
  await waitFor(() => expect(screen.queryByText(/الشركة جاهزة/)).not.toBeInTheDocument())
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
})

test('notice: how far the company is, with the way to the steps', async () => {
  const { router } = setup({ ...empty, site: 1, shift: 1 })
  await screen.findByRole('heading', { name: /2 من 5/ })
  await router.navigate('/n')
  const n = await screen.findByRole('region', { name: 'تجهيز الشركة' })
  expect(n).toHaveTextContent('2 من 5')
  expect(within(n).getByRole('link')).toHaveAttribute('href', '/hr/setup')
})

test('an executive has no setup page and nothing is counted', async () => {
  const { f } = setup(empty, exec)
  expect(await screen.findByText('overview')).toBeInTheDocument()
  expect(f.calls.filter((c) => c.table)).toHaveLength(0)
})
