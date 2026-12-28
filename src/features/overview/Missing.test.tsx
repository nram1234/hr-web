import { screen, waitFor, within } from '@testing-library/react'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import type { RolePerson } from '@/features/settings/roles'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import { MissingCard } from './MissingCard'
import { missingLines, type MissingCounts } from './missing'
import { topOfCompany } from '@/features/employees/api'

const P = (id: string, roles: RolePerson['roles']): RolePerson => ({
  employee_id: id,
  full_name_ar: id,
  full_name_en: null,
  job_title: null,
  status: 'active',
  has_account: true,
  roles,
})
const two = [P('h1', ['hr', 'company_admin']), P('h2', ['hr']), P('x', ['executive'])]
const full: MissingCounts = {
  shift: 0,
  account: 0,
  manager: 0,
  gender: 0,
  pay: 0,
  leaveTypes: 8,
  leaves: 0,
  regularizations: 0,
  exceptions: 0,
}
const c = (count: number | null) => ({ data: null, error: null, count })

/** counts in query order: shift, account, manager, gender, pay */
function setup(staff: (number | null)[], rest = { types: 8, leaves: 0, regs: 0, exc: 0 }, people = two) {
  const f = createFakeSupabase()
  fake.current = f
  f.rpc('company_roles', { data: people, error: null })
  f.table('employees', ...staff.map(c))
  f.table('leave_types', c(rest.types))
  f.table('leave_requests', c(rest.leaves))
  f.table('regularization_requests', c(rest.regs))
  f.table('attendance_events', c(rest.exc))
  return { f, ...renderWithProviders(<MissingCard today="2026-12-28" />, { session: hrSession }) }
}

beforeEach(() => setLang('ar'))

test('lines: only what is missing, blocking ones first', () => {
  expect(missingLines(full, two)).toEqual([])
  const l = missingLines({ ...full, leaveTypes: 0, pay: 2, gender: 1, exceptions: 3 }, [two[0]!])
  expect(l.map((x) => [x.key, x.n])).toEqual([
    ['webMissingLeaveTypes', null],
    ['webMissingApprover', null],
    ['webMissingPay', 2],
    ['webMissingGender', 1],
    ['webMissingExceptions', 3],
  ])
})

test('top of the company: executives and company admins, not HR or team leads', () => {
  expect(topOfCompany([...two, P('t', ['team_lead'])])).toEqual(['h1', 'x'])
})

test('each line has its number and opens the place to fix it', async () => {
  const { f } = setup([1, 2, 3, 4, 5], { types: 0, leaves: 6, regs: 7, exc: 8 }, [two[0]!])
  const card = (await screen.findByRole('heading', { name: 'ناقص ومحتاج متابعة' })).closest('section')!
  const got = within(card)
    .getAllByRole('link')
    .map((a) => [a.getAttribute('href'), a.querySelector('.num')?.textContent ?? null])
  expect(got).toEqual([
    ['/hr/settings?tab=leave_policies', null],
    ['/hr/settings?tab=roles', null],
    ['/hr/payroll?tab=compensation&missing=1', '5'],
    ['/hr/employees?missing=shift', '1'],
    ['/hr/employees?missing=account', '2'],
    ['/hr/employees?missing=manager', '3'],
    ['/hr/employees?missing=gender', '4'],
    ['/hr/leaves', '6'],
    ['/hr/attendance?tab=regularizations', '7'],
    ['/hr/attendance?tab=exceptions', '8'],
  ])
  const emp = f.calls.filter((x) => x.table === 'employees')
  // people who left never count; pay looks at the salary in effect today
  expect(emp.filter((x) => x.op === 'neq' && x.args[1] === 'terminated')).toHaveLength(5)
  expect(emp.some((x) => x.op === 'lte' && x.args[0] === 'comp.effective_from' && x.args[1] === '2026-12-28')).toBe(
    true,
  )
  expect(emp.filter((x) => x.op === 'not').map((x) => x.args)).toEqual([['id', 'in', '(h1)']])
  // two days, by the clock
  const before = f.calls.find((x) => x.table === 'leave_requests' && x.op === 'lt')!.args[1] as string
  expect(Math.abs(Date.now() - 2 * 86_400_000 - Date.parse(before))).toBeLessThan(60_000)
})

test('nothing missing: no card', async () => {
  const { f } = setup([0, 0, 0, 0, 0])
  await waitFor(() => expect(f.calls.some((x) => x.table === 'attendance_events')).toBe(true))
  await new Promise((r) => setTimeout(r, 30))
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('a failed or missing count shows an error, never "all good"', async () => {
  setup([0, null, 0, 0, 0])
  expect(await screen.findByRole('button', { name: /حاول تاني|إعادة/ })).toBeInTheDocument()
})

test('HR right taken away since sign-in: no counts are read', async () => {
  const f = createFakeSupabase()
  fake.current = f
  f.rpc('company_roles', { data: null, error: { code: '42501', message: 'not allowed' } })
  renderWithProviders(<MissingCard today="2026-12-28" />, { session: hrSession })
  await screen.findByRole('heading', { name: 'ناقص ومحتاج متابعة' })
  expect(f.calls.some((x) => x.table === 'employees')).toBe(false)
})
