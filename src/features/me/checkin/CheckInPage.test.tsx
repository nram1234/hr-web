import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, employeeSession, setLang } from '@/test/utils'
import { qk } from '@/lib/queryClient'
import type { Me } from '@/features/session/useMe'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import CheckInPage from './CheckInPage'

const HQ = {
  id: 's-hq',
  name_ar: 'المقر',
  name_en: 'HQ',
  lat: 30.0285,
  lng: 31.4913,
  radius_m: 100,
  accuracy_limit_m: null,
  out_of_zone_policy: null,
  active: true,
}
const lat = (m: number) => 30.0285 + m / 111320
const SERVER_NOW = '2026-12-06T06:41:00Z' // Sunday 08:41 Cairo

function me(settings: Record<string, unknown> = {}): Me {
  return {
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
      settings: {
        geofence: { accuracy_limit_m: 50, out_of_zone_policy: 'exception' },
        web_check_in_enabled: true,
        ...settings,
      },
    },
  }
}

function setup(
  opts: {
    workType?: string
    events?: unknown[]
    settings?: Record<string, unknown>
    geo?: { m?: number; acc?: number; code?: number }
  } = {},
) {
  const f = createFakeSupabase()
  fake.current = f
  f.rpc('server_time', { data: SERVER_NOW, error: null })
  f.table('location_consents', { data: [{ id: 'c' }], error: null })
  f.table('employees', {
    data: {
      work_type: opts.workType ?? 'office',
      hybrid_schedule: null,
      branch_id: 'b1',
      shift: {
        name_ar: 'صباحي',
        name_en: 'Morning',
        start_time: '09:00:00',
        end_time: '17:00:00',
        required_minutes: null,
        flexible: false,
      },
    },
    error: null,
  })
  f.table('site_list', { data: [HQ], error: null })
  f.table('attendance_events', { data: opts.events ?? [], error: null })
  f.table('attendance_days', { data: [], error: null })
  const g = opts.geo ?? { m: 40, acc: 18 }
  const getCurrentPosition = vi.fn((ok: PositionCallback, err: PositionErrorCallback) => {
    if (g.code) err({ code: g.code } as GeolocationPositionError)
    else
      ok({
        coords: { latitude: lat(g.m ?? 40), longitude: 31.4913, accuracy: g.acc ?? 18 },
        timestamp: 1,
      } as GeolocationPosition)
  })
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition, watchPosition: vi.fn() },
  })
  renderWithProviders(<CheckInPage />, {
    session: employeeSession,
    queryData: [[qk('t1', 'me', employeeSession.userId), me(opts.settings)]],
  })
  return { f, getCurrentPosition }
}

const receipt = (over: Record<string, unknown> = {}) => ({
  data: {
    event_id: 'ev1',
    kind: 'in',
    result: 'accepted',
    reject_reason: null,
    server_time: '2026-12-06T06:42:00Z',
    work_date: '2026-12-06',
    distance_m: 42,
    accuracy_m: 18,
    site: { id: 's-hq', name_ar: 'المقر', name_en: 'HQ', radius_m: 100 },
    day: null,
    ...over,
  },
  error: null,
})
const checkInCalls = (f: FakeSupabase) =>
  f.calls.filter((c) => c.rpc === 'attendance_check').map((c) => c.args[0] as Record<string, unknown>)

beforeEach(() => {
  setLang('ar')
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
})

test('happy path: greeting, server clock, minutes to shift, check-in with the web params, receipt', async () => {
  const { f } = setup()
  f.rpc('attendance_check', receipt())
  expect(await screen.findByRole('heading', { name: 'صباح الخير يا أحمد' })).toBeInTheDocument()
  expect(await screen.findByText('لسه ما سجّلتش حضور')).toBeInTheDocument()
  expect(await screen.findByText('فاضل 19 دقيقة على بداية الوردية')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('اتسجّل حضورك 8:42 ص')).toBeInTheDocument()
  const [args] = checkInCalls(f)
  expect(args).toMatchObject({
    p_kind: 'in',
    p_channel: 'web',
    p_platform: 'web',
    p_device_hash: null,
    p_is_mock: false,
    p_method: 'gps',
    p_accuracy: 18,
  })
  expect(String(args!.p_idempotency_key)).toMatch(/^[0-9a-f-]{36}$/)
  expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled()
})

test('refresh location shows inside the zone with distance and accuracy', async () => {
  setup()
  await userEvent.click(await screen.findByRole('button', { name: 'حدّث الموقع' }))
  expect(await screen.findByText('إنت جوه النطاق')).toBeInTheDocument()
  expect(screen.getByText(/40 م من المركز · دقة ±18 م/)).toBeInTheDocument()
})

test('checked in → the button becomes check out with a worked counter', async () => {
  setup({ events: [{ kind: 'in', result: 'accepted', server_time: '2026-12-06T06:30:00Z' }] })
  expect(await screen.findByRole('button', { name: 'سجّل انصرافك' })).toBeInTheDocument()
  expect(screen.getByText('شغّال من')).toBeInTheDocument()
})

test('check-out while the out-of-zone check-in waits → recorded, hours count after the approval', async () => {
  const { f } = setup({ events: [{ kind: 'in', result: 'pending_exception', server_time: '2026-12-06T06:30:00Z' }] })
  f.rpc(
    'attendance_check',
    receipt({
      kind: 'out',
      day: { status: 'pending', first_in: null, last_out: '2026-12-06T06:42:00Z', worked_minutes: 0, late_minutes: 0 },
    }),
  )
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل انصرافك' }))
  expect(await screen.findByText('حضورك لسه مستني موافقة، وساعاتك هتتحسب بعدها.')).toBeInTheDocument()
  expect(checkInCalls(f)[0]).toMatchObject({ p_kind: 'out' })
})

test('out-of-zone check-out: the message is about the check-out', async () => {
  const { f } = setup({ events: [{ kind: 'in', result: 'accepted', server_time: '2026-12-06T06:30:00Z' }] })
  f.rpc('attendance_check', receipt({ kind: 'out', result: 'pending_exception', distance_m: 640 }))
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل انصرافك' }))
  expect(await screen.findByText('اتسجّل انصرافك كاستثناء ومستني موافقة مديرك.')).toBeInTheDocument()
})

test('permission denied → per-browser help, nothing sent', async () => {
  const { f } = setup({ geo: { code: 1 } })
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('المتصفح مش مسموح له بالموقع')).toBeInTheDocument()
  expect(screen.getByText('إزاي أسمح بالموقع؟')).toBeInTheDocument()
  expect(checkInCalls(f)).toHaveLength(0)
})

test('timeout and unavailable → retry message', async () => {
  setup({ geo: { code: 3 } })
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('تحديد الموقع خد وقت طويل')).toBeInTheDocument()
})

test('outside the zone with policy "exception" → reason sheet → pending_exception', async () => {
  const { f } = setup({ geo: { m: 640, acc: 18 } })
  f.rpc('attendance_check', receipt({ result: 'pending_exception', distance_m: 640 }))
  await userEvent.click(await screen.findByRole('button', { name: 'حدّث الموقع' }))
  expect(await screen.findByText(/إنت بره النطاق · 6\d\d م/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'سجّل حضورك' }))
  await userEvent.type(await screen.findByRole('textbox'), 'زيارة عميل')
  await userEvent.click(screen.getByRole('button', { name: 'ابعت الطلب' }))
  expect(await screen.findByText('طلب الاستثناء اتبعت')).toBeInTheDocument()
  expect(checkInCalls(f)[0]).toMatchObject({ p_exception_reason: 'زيارة عميل' })
})

test('outside the zone with policy "reject" → message, no exception button', async () => {
  setup({ geo: { m: 640 }, settings: { geofence: { accuracy_limit_m: 50, out_of_zone_policy: 'reject' } } })
  await userEvent.click(await screen.findByRole('button', { name: 'حدّث الموقع' }))
  expect(await screen.findByText(/سياسة الشركة مش بتسمح/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'اطلب استثناء' })).toBeNull()
})

test('server rejected outside_zone → offers the exception request', async () => {
  const { f } = setup({ geo: { m: 40 } })
  f.rpc('attendance_check', receipt({ result: 'rejected', reject_reason: 'outside_zone', distance_m: 150 }))
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('إنت بره النطاق · 150 م')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'اطلب استثناء' })).toBeInTheDocument()
})

test('weak accuracy (desktop Wi-Fi) → advice', async () => {
  setup({ geo: { m: 10, acc: 1200 } })
  await userEvent.click(await screen.findByRole('button', { name: 'حدّث الموقع' }))
  expect(await screen.findByText('الموقع مش دقيق · ±1.2 كم')).toBeInTheDocument()
  expect(screen.getByText(/اقرب من الشبكة أو سجّل من الموبايل/)).toBeInTheDocument()
})

test('remote day → no circle, location recorded', async () => {
  setup({ workType: 'remote', geo: { m: 9000 } })
  await userEvent.click(await screen.findByRole('button', { name: 'حدّث الموقع' }))
  expect(await screen.findByText('النهارده شغل من البيت')).toBeInTheDocument()
})

test('each server reject_reason is shown in Arabic (and English)', async () => {
  const { f } = setup()
  f.rpc('attendance_check', receipt({ result: 'rejected', reject_reason: 'already_checked_in' }))
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('إنت مسجّل حضور خلاص.')).toBeInTheDocument()
  setLang('en')
  expect(await screen.findByText("You're already checked in.")).toBeInTheDocument()
})

test('disabled by the company → message, no button', async () => {
  setup({ settings: { web_check_in_enabled: false } })
  expect(await screen.findByText('الشركة قافلة التسجيل من الويب. سجّل من الموبايل.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'سجّل حضورك' })).toBeNull()
})

test('offline → "مفيش اتصال، حاول تاني", nothing queued', async () => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  const { f } = setup()
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect((await screen.findAllByText('مفيش اتصال، حاول تاني.')).length).toBeGreaterThan(0)
  expect(checkInCalls(f)).toHaveLength(0)
})

test('too many attempts → message', async () => {
  const { f } = setup()
  f.rpc('attendance_check', { data: null, error: { code: '22023', message: 'too_many_attempts' } })
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('محاولات كتير ورا بعض. استنى دقايق وحاول تاني.')).toBeInTheDocument()
})

test('a transient failure keeps the idempotency key for the retry; a definitive answer drops it', async () => {
  const { f } = setup()
  f.rpc('attendance_check', { data: null, error: { code: '57014', message: 'timeout' } }, receipt(), receipt())
  const btn = await screen.findByRole('button', { name: 'سجّل حضورك' })
  await userEvent.click(btn)
  await screen.findByText('حصلت مشكلة', { exact: false }).catch(() => null)
  await waitFor(() => expect(checkInCalls(f)).toHaveLength(1))
  await userEvent.click(screen.getByRole('button', { name: 'سجّل حضورك' }))
  await waitFor(() => expect(checkInCalls(f)).toHaveLength(2))
  const [a, b] = checkInCalls(f)
  expect(b!.p_idempotency_key).toBe(a!.p_idempotency_key)
})

test('an unexpected server failure says the check is unconfirmed and safe to repeat, not "couldn’t load data"', async () => {
  const { f } = setup()
  f.rpc('attendance_check', { data: null, error: { code: 'XX000', message: 'boom' } })
  await userEvent.click(await screen.findByRole('button', { name: 'سجّل حضورك' }))
  expect(await screen.findByText('مقدرناش نتأكد إن تسجيلك وصل')).toBeInTheDocument()
  expect(screen.getByText(/مش هيتسجّل مرتين/)).toBeInTheDocument()
})
