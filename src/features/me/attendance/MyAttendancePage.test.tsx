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
import { summarize } from './api'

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

function setup() {
  const f = createFakeSupabase()
  fake.current = f
  f.table('attendance_days', { data: days, error: null })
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

test('ar: summary, day rows with web badge, correction request payload in tenant time', async () => {
  const f = setup()
  expect(await screen.findByRole('heading', { name: 'سجل الحضور' })).toBeInTheDocument()
  expect(await screen.findByText('مفيش انصراف مسجّل', { exact: false })).toBeInTheDocument()
  expect(screen.getAllByText('ويب').length).toBe(1)
  expect(screen.getByText('متأخر 20 د')).toBeInTheDocument()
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

test('en: title, next month disabled on the current month', async () => {
  setLang('en')
  setup()
  expect(await screen.findByRole('heading', { name: 'Attendance log' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled()
  expect(await screen.findByRole('button', { name: 'Request a correction' })).toBeInTheDocument()
})
