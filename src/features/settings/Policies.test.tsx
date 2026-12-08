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
import SettingsPage from './SettingsPage'
import {
  isNight,
  leaveTypeErrors,
  leaveTypePayload,
  newLeaveType,
  newShift,
  parseAccrual,
  shiftErrors,
  shiftPayload,
} from './policies'

const SHIFTS = [
  {
    id: 'sh1',
    name_ar: 'صباحي',
    name_en: 'Morning',
    flexible: false,
    start_time: '09:00:00',
    end_time: '17:00:00',
    required_minutes: null,
    grace_minutes: 15,
    break_minutes: 60,
    work_days: [0, 1, 2, 3, 4],
    active: true,
  },
  {
    id: 'sh2',
    name_ar: 'ليلي',
    name_en: 'Night',
    flexible: false,
    start_time: '22:00:00',
    end_time: '06:00:00',
    required_minutes: null,
    grace_minutes: 10,
    break_minutes: 30,
    work_days: [0, 1, 2, 3, 4],
    active: true,
  },
  {
    id: 'sh3',
    name_ar: 'مرنة',
    name_en: 'Flexible',
    flexible: true,
    start_time: null,
    end_time: null,
    required_minutes: 480,
    grace_minutes: null,
    break_minutes: 0,
    work_days: [0, 1, 2, 3, 4],
    active: false,
  },
]
const TYPES = [
  {
    id: 'lt1',
    code: 'annual',
    name_ar: 'سنوية',
    name_en: 'Annual',
    paid: true,
    tracks_balance: true,
    requires_attachment: false,
    requires_hr_approval: true,
    counts_weekends: false,
    allows_half_day: true,
    accrual: { per_year: 21, daily: true, by_service_years: [{ years: 10, days: 30 }] },
    carry_over_max: 7,
    expires_after_months: 3,
    max_days_per_request: null,
    sort_order: 1,
    active: true,
  },
  {
    id: 'lt2',
    code: 'unpaid',
    name_ar: 'بدون مرتب',
    name_en: 'Unpaid',
    paid: false,
    tracks_balance: false,
    requires_attachment: false,
    requires_hr_approval: false,
    counts_weekends: false,
    allows_half_day: false,
    accrual: {},
    carry_over_max: null,
    expires_after_months: null,
    max_days_per_request: 30,
    sort_order: 5,
    active: true,
  },
]

function setup(path: string, session = hrSession) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('shifts', { data: SHIFTS, error: null })
  f.table('leave_types', { data: TYPES, error: null })
  const r = renderWithProviders(<SettingsPage />, {
    session,
    path,
    routes: [{ path: '/hr/settings', element: <SettingsPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('shift helpers: night detection, validation, payload (flexible clears times)', () => {
  expect(isNight(SHIFTS[1]!)).toBe(true)
  expect(isNight(SHIFTS[0]!)).toBe(false)
  const d = newShift([5, 6])
  expect(d.work_days).toEqual([0, 1, 2, 3, 4])
  expect(shiftErrors(d)).toEqual({ name_ar: 'commonRequired' })
  expect(shiftErrors({ ...d, name_ar: 'صباحي', end_time: '09:00' }).times).toBe('webShiftSameTimes')
  expect(shiftErrors({ ...d, name_ar: 'مرنة', flexible: true, required_minutes: 30 }).required).toBe(
    'webShiftRequiredInvalid',
  )
  expect(shiftErrors({ ...d, name_ar: 'x y', work_days: [] }).days).toBe('webShiftNoDays')
  expect(shiftPayload({ ...d, name_ar: 'مرنة', flexible: true, work_days: [4, 0] })).toMatchObject({
    start_time: null,
    end_time: null,
    required_minutes: 480,
    work_days: [0, 4],
  })
  expect(shiftPayload({ ...d, name_ar: 'ص', start_time: '09:00:00' })).toMatchObject({
    start_time: '09:00',
    required_minutes: null,
  })
})

test('leave policy helpers: accrual parsing, code rules, tiers, payload', () => {
  expect(parseAccrual({ per_year: 21, by_service_years: [{ years: 10, days: 30 }] })).toEqual({
    per_year: 21,
    daily: false,
    by_service_years: [{ years: 10, days: 30 }],
  })
  expect(parseAccrual(null)).toEqual({ per_year: 0, daily: false, by_service_years: [] })
  const d = { ...newLeaveType(6), name_ar: 'دراسية' }
  expect(leaveTypeErrors({ ...d, code: 'Bad Code' }, []).code).toBe('webLeaveCodeInvalid')
  expect(leaveTypeErrors({ ...d, code: 'annual' }, ['annual']).code).toBe('webLeaveCodeTaken')
  const tiers = {
    per_year: 21,
    daily: false,
    by_service_years: [
      { years: 10, days: 30 },
      { years: 10, days: 25 },
    ],
  }
  expect(leaveTypeErrors({ ...d, code: 'study', accrual: tiers }, []).tiers).toBe('webTierDuplicate')
  expect(leaveTypeErrors({ ...d, code: 'study', carry_over_max: 999 }, []).numbers).toBe('webDaysInvalid')
  const p = leaveTypePayload({
    ...d,
    tracks_balance: false,
    accrual: { per_year: 21, daily: true, by_service_years: [{ years: 5, days: 25 }] },
    carry_over_max: 5,
  })
  expect(p.accrual).toEqual({ per_year: 0, daily: false, by_service_years: [] })
  expect(p.carry_over_max).toBeNull()
  expect(p.allowed_gender).toBe('all')
  expect(leaveTypePayload({ ...d, allowed_gender: 'female' }).allowed_gender).toBe('female')
})

test('shifts tab: table (time, night chip, flexible, days, status) → add → insert', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/settings?tab=shifts')
  const table = await screen.findByRole('table', { name: 'الورديات' })
  const night = (await within(table).findByText('ليلي')).closest('tr')!
  expect(within(night).getByText('22:00–06:00')).toBeInTheDocument()
  expect(within(night).getByText('بتعدّي نص الليل')).toBeInTheDocument()
  const flex = within(table).getByText('مرنة').closest('tr')!
  expect(within(flex).getByText(/وردية مرنة · 8 س/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '+ وردية' }))
  const dlg = await screen.findByRole('dialog')
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(await within(dlg).findByText('مطلوب')).toBeInTheDocument()
  await user.type(within(dlg).getByLabelText('اسم الوردية'), 'مسائي')
  const start = within(dlg).getByLabelText('البداية')
  await user.clear(start)
  await user.type(start, '14:00')
  const end = within(dlg).getByLabelText('النهاية')
  await user.clear(end)
  await user.type(end, '22:00')
  // drop Thursday (4)
  const thu = within(dlg)
    .getAllByRole('button', { pressed: true })
    .find((b) => /خميس/.test(b.textContent ?? ''))!
  await user.click(thu)
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'shifts' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'shifts' && c.op === 'insert')!.args[0]).toMatchObject({
    tenant_id: 't1',
    name_ar: 'مسائي',
    start_time: '14:00',
    end_time: '22:00',
    work_days: [0, 1, 2, 3],
    flexible: false,
  })
})

test('shifts: edit a shift into a flexible one → update with required minutes', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/settings?tab=shifts')
  await user.click(await screen.findByRole('button', { name: 'تعديل — صباحي' }))
  const dlg = await screen.findByRole('dialog')
  await user.click(within(dlg).getByRole('switch', { name: 'وردية مرنة' }))
  const req = within(dlg).getByLabelText('الساعات المطلوبة في اليوم')
  await user.clear(req)
  await user.type(req, '7.5')
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'shifts' && c.op === 'update')).toBe(true))
  expect(f.calls.find((c) => c.table === 'shifts' && c.op === 'update')!.args[0]).toMatchObject({
    flexible: true,
    start_time: null,
    required_minutes: 450,
  })
})

test('leave policies tab: law note, rows with path + rules → edit tiers / carry-over → update', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/settings?tab=leave_policies')
  expect(await screen.findByText(/راجعها مع HR\/القانوني/)).toBeInTheDocument()
  const table = await screen.findByRole('table', { name: 'سياسات الإجازات' })
  const annual = (await within(table).findByText('سنوية')).closest('tr')!
  expect(within(annual).getByText('21')).toBeInTheDocument()
  expect(within(annual).getByText('الموظف ← المدير ← الـ HR')).toBeInTheDocument()
  expect(within(annual).getByText('استحقاق يومي')).toBeInTheDocument()
  expect(within(annual).getByText('حسب سنوات الخدمة')).toBeInTheDocument()
  const unpaid = within(table).getByText('بدون مرتب', { selector: 'b' }).closest('tr')!
  expect(within(unpaid).getByText('الموظف ← المدير')).toBeInTheDocument()
  await user.click(within(annual).getByRole('button', { name: 'تعديل — سنوية' }))
  const dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByLabelText('الكود')).toBeDisabled()
  await user.click(within(dlg).getByRole('button', { name: '+ شريحة' }))
  const years = within(dlg).getAllByLabelText('بعد كام سنة خدمة')
  await user.clear(years[1]!)
  await user.type(years[1]!, '5')
  const days = within(dlg).getAllByLabelText('أيام في السنة')
  await user.clear(days[2]!)
  await user.type(days[2]!, '25')
  const carry = within(dlg).getByLabelText('أقصى ترحيل')
  await user.clear(carry)
  await user.type(carry, '10')
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'leave_types' && c.op === 'update')).toBe(true))
  expect(f.calls.find((c) => c.table === 'leave_types' && c.op === 'update')!.args[0]).toMatchObject({
    accrual: {
      per_year: 21,
      daily: true,
      by_service_years: [
        { years: 5, days: 25 },
        { years: 10, days: 30 },
      ],
    },
    carry_over_max: 10,
    requires_hr_approval: true,
  })
})

test('new leave type → insert with code, tenant and next sort order', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/settings?tab=leave_policies')
  await user.click(await screen.findByRole('button', { name: '+ نوع إجازة' }))
  const dlg = await screen.findByRole('dialog')
  await user.type(within(dlg).getByLabelText('اسم النوع'), 'دراسية')
  await user.type(within(dlg).getByLabelText('الكود'), 'annual')
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(await within(dlg).findByText('الكود ده مستخدم')).toBeInTheDocument()
  await user.clear(within(dlg).getByLabelText('الكود'))
  await user.type(within(dlg).getByLabelText('الكود'), 'study')
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'leave_types' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'leave_types' && c.op === 'insert')!.args[0]).toMatchObject({
    code: 'study',
    tenant_id: 't1',
    sort_order: 6,
    name_ar: 'دراسية',
  })
})

test('read-only: no add / edit buttons', async () => {
  setup('/hr/settings?tab=shifts', { ...hrSession, roles: ['employee', 'executive'] })
  await screen.findByRole('table', { name: 'الورديات' })
  expect(screen.queryByRole('button', { name: '+ وردية' })).toBeNull()
  expect(screen.queryByRole('button', { name: /تعديل —/ })).toBeNull()
})
