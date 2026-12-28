import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, employeeSession, setLang } from '@/test/utils'
import { qk } from '@/lib/queryClient'
import { localDateKey } from '@/lib/format'
import type { Me } from '@/features/session/useMe'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import MyAttendancePage from './MyAttendancePage'
import { isNextDay, shiftDate, summarize, tooLong } from './api'

const month = localDateKey(new Date(), 'Africa/Cairo').slice(0, 7)
const d1 = `${month}-01`
const d2 = `${month}-02`

const me: Me = {
  employeeId: 'e1',
  nameAr: 'أحمد سمير',
  nameEn: 'Ahmed Samir',
  jobTitle: null,
  departmentAr: null,
  departmentEn: null,
  workType: 'office',
  tenant: {
    id: 't1',
    name: 'نايل تك',
    nameEn: 'Nile Tech',
    code: 'NILE-TECH',
    timezone: 'Africa/Cairo',
    weekendDays: [5, 6],
    settings: {},
  },
}

const days = [
  {
    work_date: d2,
    status: 'late',
    first_in: `${d2}T07:20:00Z`,
    last_out: null,
    worked_minutes: 0,
    late_minutes: 20,
    needs_regularization: true,
  },
  {
    work_date: d1,
    status: 'present',
    first_in: `${d1}T06:51:00Z`,
    last_out: `${d1}T15:04:00Z`,
    worked_minutes: 493,
    late_minutes: 0,
    needs_regularization: false,
  },
]

function setup(rows: unknown[] = days) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('attendance_days', { data: rows, error: null })
  f.table('attendance_events', { data: [{ work_date: d1 }], error: null })
  f.table('regularization_requests', { data: [], error: null })
  f.table('holidays', { data: [], error: null })
  renderWithProviders(<MyAttendancePage />, {
    session: employeeSession,
    queryData: [[qk('t1', 'me', employeeSession.userId), me]],
  })
  return f
}

beforeEach(() => setLang('ar'))

test('summarize counts statuses and worked minutes', () => {
  expect(summarize(days as never)).toMatchObject({ present: 1, late: 1, absent: 0, worked: 493 })
})

test('summarize: half-day leave counts as halves (worked, late, missed, still to come)', () => {
  const d = (over: object) => ({
    ...days[0]!,
    status: 'half_day',
    half_leave: true,
    first_in: null,
    late_minutes: 0,
    ...over,
  })
  const s = summarize([
    d({ first_in: '2026-12-01T11:00:00Z' }),
    d({ first_in: '2026-12-01T11:00:00Z', late_minutes: 40 }),
    d({ status: 'absent' }),
    d({}),
    d({ status: 'absent', half_leave: false }),
  ] as never)
  expect(s).toMatchObject({ present: 0.5, late: 0.5, absent: 1.5, leave: 2 })
})

test('ar: summary, day rows with web badge, correction request payload in tenant time', async () => {
  const f = setup()
  expect(await screen.findByRole('heading', { name: 'سجل الحضور' })).toBeInTheDocument()
  expect(await screen.findByText('مفيش انصراف مسجّل', { exact: false })).toBeInTheDocument()
  expect(screen.getAllByText('ويب').length).toBe(1)
  expect(screen.getByText('متأخر 20 د')).toBeInTheDocument()
  // "8 س 13 د" sits in a forced-LTR number box: without its own direction the hours and minutes swap places
  for (const x of screen.getAllByText(/^\d+ س \d+ د$/)) expect(x).toHaveAttribute('dir', 'auto')
  expect(screen.getByRole('grid')).toBeInTheDocument()
  f.rpc('submit_regularization', { data: 'r1', error: null })
  await userEvent.click(screen.getByRole('button', { name: 'طلب تصحيح' }))
  const dlg = await screen.findByRole('dialog')
  await userEvent.type(within(dlg).getByLabelText('وقت الانصراف'), '17:00')
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  expect(within(dlg).getByText('مطلوب', { exact: false })).toBeInTheDocument()
  await userEvent.type(within(dlg).getByLabelText('السبب'), 'نسيت أسجّل الانصراف')
  await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  const call = f.calls.find((c) => c.rpc === 'submit_regularization')!
  expect(call.args[0]).toMatchObject({
    p_work_date: d2,
    p_requested_in: `${d2}T07:20:00.000Z`,
    p_requested_out: `${d2}T15:00:00.000Z`,
    p_reason: 'نسيت أسجّل الانصراف',
  })
})

test('limits: next morning, 16 hours', () => {
  expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
  expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28')
  expect([isNextDay('22:00', '06:00'), isNextDay('09:00', '17:00'), isNextDay('', '06:00')]).toEqual([
    true,
    false,
    false,
  ])
  expect([
    tooLong('06:00', '22:00'),
    tooLong('06:00', '22:01'),
    tooLong('22:00', '06:00'),
    tooLong('09:00', '08:00'),
  ]).toEqual([false, true, false, true])
})

const missedOut = (date: string, first_in: string) => ({
  work_date: date,
  status: 'present',
  first_in,
  last_out: null,
  worked_minutes: 0,
  late_minutes: 0,
  needs_regularization: true,
})

test('night shift: a check-out before the check-in time is sent as the next morning; over 16 hours is stopped', async () => {
  const f = setup([missedOut('2026-12-10', '2026-12-10T20:00:00Z')]) // 22:00 in Cairo
  f.rpc('submit_regularization', { data: null, error: { code: '22023', message: 'regularization_wrong_day' } })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T10:00:00Z') })
  try {
    await userEvent.click(await screen.findByRole('button', { name: 'طلب تصحيح' }))
    const dlg = await screen.findByRole('dialog')
    const out = within(dlg).getByLabelText('وقت الانصراف')
    await userEvent.type(within(dlg).getByLabelText('السبب'), 'نسيت أسجّل')
    await userEvent.type(out, '21:00')
    await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
    expect(await within(dlg).findByText(/أكتر من 16 ساعة/)).toBeInTheDocument()
    expect(f.calls.some((c) => c.rpc === 'submit_regularization')).toBe(false)
    await userEvent.clear(out)
    await userEvent.type(out, '06:00')
    expect(await within(dlg).findByText('صباح اليوم اللي بعده')).toBeInTheDocument()
    await userEvent.click(within(dlg).getByRole('button', { name: 'ابعت الطلب' }))
    expect(await within(dlg).findByText(/مش تبع اليوم ده/)).toBeInTheDocument()
    expect(f.calls.find((c) => c.rpc === 'submit_regularization')!.args[0]).toMatchObject({
      p_work_date: '2026-12-10',
      p_requested_in: '2026-12-10T20:00:00.000Z',
      p_requested_out: '2026-12-11T04:00:00.000Z',
    })
  } finally {
    vi.useRealTimers()
  }
})

test('a day older than 31 days says so instead of offering a correction', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T10:00:00Z') })
  try {
    setup([missedOut('2026-11-22', '2026-11-22T07:00:00Z'), missedOut('2026-11-21', '2026-11-21T07:00:00Z')])
    expect(await screen.findAllByRole('button', { name: 'طلب تصحيح' })).toHaveLength(1)
    expect(screen.getAllByText('فات ميعاد التصحيح (31 يوم)')).toHaveLength(1)
  } finally {
    vi.useRealTimers()
  }
})

test('en: title, next month disabled on the current month', async () => {
  setLang('en')
  setup()
  expect(await screen.findByRole('heading', { name: 'Attendance log' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled()
  expect(await screen.findByRole('button', { name: 'Request a correction' })).toBeInTheDocument()
})
