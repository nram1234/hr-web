import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import { localDateKey } from '@/lib/format'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import LiveAttendancePage from './LiveAttendancePage'
import { eventTone, mapPoints, summarizeMonth, type LiveEvent } from './api'

const today = localDateKey(new Date(), 'Africa/Cairo')
const at = (hm: string) => new Date(`${today}T${hm}:00+02:00`).toISOString()
const ev = (o: Partial<LiveEvent> & { id: string; employee_id: string }): LiveEvent => ({
  kind: 'in',
  server_time: at('08:42'),
  captured_offline_at: null,
  uploaded_late: false,
  distance_m: 42,
  site_id: 's1',
  method: 'gps',
  is_mock: false,
  result: 'accepted',
  reject_reason: null,
  channel: 'mobile',
  ...o,
})
const EVENTS: LiveEvent[] = [
  ev({ id: 'v1', employee_id: 'e1', server_time: at('10:31'), distance_m: 52, channel: 'web' }),
  ev({ id: 'v2', employee_id: 'e2', server_time: at('09:47'), distance_m: 380, result: 'pending_exception' }),
  ev({
    id: 'v3',
    employee_id: 'e3',
    server_time: at('09:12'),
    captured_offline_at: at('08:55'),
    uploaded_late: true,
  }),
  ev({ id: 'v4', employee_id: 'e4', server_time: at('08:58'), site_id: null, distance_m: null }),
  ev({
    id: 'v5',
    employee_id: 'e5',
    server_time: at('08:50'),
    is_mock: true,
    result: 'rejected',
    reject_reason: 'mock_location',
  }),
  ev({ id: 'v6', employee_id: 'e6', server_time: at('08:42') }),
]
const PEOPLE = [
  ['e1', 'ليلى إبراهيم', 'Laila Ibrahim'],
  ['e2', 'منى خالد', 'Mona Khaled'],
  ['e3', 'شريف عماد', 'Sherif Emad'],
  ['e4', 'نور عادل', 'Nour Adel'],
  ['e5', 'يوسف عبدالله', 'Youssef Abdallah'],
  ['e6', 'أحمد سمير', 'Ahmed Samir'],
].map(([id, ar, en]) => ({ id, full_name_ar: ar, full_name_en: en }))
const SITES = [
  { id: 's1', name_ar: 'المقر', name_en: 'HQ', kind: 'branch', radius_m: 100, lat: 30.05, lng: 31.23 },
  { id: 's2', name_ar: 'فرع المعادي', name_en: 'Maadi', kind: 'branch', radius_m: 150, lat: 29.96, lng: 31.25 },
]

function setup(path = '/hr/attendance', before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('site_list', { data: SITES, error: null })
  f.table('attendance_events', { data: EVENTS, error: null })
  f.table('attendance_event_locations', {
    data: EVENTS.map((e, i) => ({ id: e.id, lat: 30.05 + i * 0.0001, lng: 31.23 })),
    error: null,
  })
  f.table('attendance_days', {
    data: [
      { employee_id: 'e1', status: 'late' },
      { employee_id: 'e6', status: 'present' },
    ],
    error: null,
  })
  f.table('employee_directory', { data: PEOPLE, error: null })
  f.table('regularization_requests', { data: [], error: null })
  before?.(f)
  const r = renderWithProviders(<LiveAttendancePage />, {
    session: hrSession,
    path,
    routes: [{ path: '/hr/attendance', element: <LiveAttendancePage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('helpers: tone per event, one map point per employee, month summary', () => {
  expect(eventTone(EVENTS[0]!, 'late')).toMatchObject({ tone: 'late', key: 'statusLate' })
  expect(eventTone(EVENTS[1]!, undefined).key).toBe('statusOutOfZone')
  expect(eventTone(EVENTS[2]!, undefined).key).toBe('statusLateUpload')
  expect(eventTone(EVENTS[3]!, undefined).key).toBe('statusRemote')
  expect(eventTone(EVENTS[4]!, undefined).key).toBe('statusRejected')
  expect(eventTone(EVENTS[5]!, 'present').key).toBe('statusOnTime')
  const board = {
    events: [ev({ id: 'o', employee_id: 'e1', kind: 'out' }), ...EVENTS, ev({ id: 'old', employee_id: 'e1' })],
    points: new Map([...EVENTS, ev({ id: 'old', employee_id: 'e1' })].map((e) => [e.id, { id: e.id, lat: 1, lng: 2 }])),
    dayStatus: new Map(),
    people: new Map(),
  }
  const pts = mapPoints(board)
  expect(pts.map((p) => p.event.id)).toEqual(['v1', 'v2', 'v3', 'v4', 'v5', 'v6'])
  const rows = summarizeMonth([
    {
      employee_id: 'a',
      status: 'present',
      half_leave: false,
      first_in: null,
      late_minutes: 0,
      worked_minutes: 480,
      overtime_minutes: 0,
    },
    {
      employee_id: 'a',
      status: 'late',
      half_leave: false,
      first_in: null,
      late_minutes: 12,
      worked_minutes: 460,
      overtime_minutes: 30,
    },
    {
      employee_id: 'a',
      status: 'absent',
      half_leave: false,
      first_in: null,
      late_minutes: 0,
      worked_minutes: 0,
      overtime_minutes: 0,
    },
    {
      employee_id: 'a',
      status: 'half_day',
      half_leave: true,
      first_in: 'x',
      late_minutes: 0,
      worked_minutes: 240,
      overtime_minutes: 0,
    },
    {
      employee_id: 'a',
      status: 'absent',
      half_leave: true,
      first_in: null,
      late_minutes: 0,
      worked_minutes: 0,
      overtime_minutes: 0,
    },
    {
      employee_id: 'b',
      status: 'remote',
      half_leave: false,
      first_in: null,
      late_minutes: 0,
      worked_minutes: 300,
      overtime_minutes: 0,
    },
  ])
  expect(rows.find((r) => r.employee_id === 'a')).toEqual({
    employee_id: 'a',
    present: 2.5,
    lateDays: 1,
    lateMinutes: 12,
    absent: 1.5,
    leave: 1,
    worked: 1180,
    overtime: 30,
  })
  expect(rows.find((r) => r.employee_id === 'b')?.present).toBe(1)
})

test('live: navy feed with coral times, "ويب" badge, details per case, map + legend + privacy line', async () => {
  setup()
  expect(await screen.findByRole('heading', { level: 1, name: 'الحضور' })).toBeInTheDocument()
  const feed = await screen.findByRole('region', { name: 'آخر التسجيلات' })
  const items = await within(feed).findAllByRole('listitem')
  expect(items).toHaveLength(6)
  // web check-in → badge, late tone
  expect(within(items[0]!).getByText('ليلى إبراهيم')).toBeInTheDocument()
  expect(within(items[0]!).getByText('ويب')).toBeInTheDocument()
  expect(within(items[0]!).getByText('10:31')).toHaveClass('text-coral')
  expect(within(items[0]!).getByText('متأخر')).toBeInTheDocument()
  expect(within(items[0]!).getByText(/المقر · 52 م · GPS/)).toBeInTheDocument()
  expect(within(items[1]!).getByText(/380 م · مستني موافقة المدير/)).toBeInTheDocument()
  expect(within(items[1]!).getByText('خارج الدائرة')).toBeInTheDocument()
  expect(within(items[2]!).getByText(/سُجّل 8:55 ص وهو Offline، اترفع 9:12 ص/)).toBeInTheDocument()
  expect(within(items[2]!).getByText('8:55')).toBeInTheDocument()
  expect(within(items[3]!).getByText(/البيت · موقع مسجّل/)).toBeInTheDocument()
  expect(within(items[4]!).getByText('Mock Location اتكشف · التسجيل اترفض')).toBeInTheDocument()
  expect(within(items[5]!).getByText('في الموعد')).toBeInTheDocument()
  expect(within(items[5]!).queryByText('ويب')).toBeNull()
  expect(screen.getByRole('region', { name: /خريطة الموقع/ })).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'دليل الألوان' })).toBeInTheDocument()
  expect(screen.getByText(/مفيش تتبع مستمر/)).toBeInTheDocument()
})

test('Realtime: tenant-filtered channel on events + days, refetch on change, removed on leave', async () => {
  const { f, unmount } = setup()
  await screen.findByText('ليلى إبراهيم')
  expect(f.client.channel).toHaveBeenCalledWith('live-attendance:t1')
  const calls = f.channel.on.mock.calls as unknown as [string, Record<string, string>, () => void][]
  expect(calls.map((c) => c[1].table)).toEqual(['attendance_events', 'attendance_days'])
  expect(calls.every((c) => c[1].filter === 'tenant_id=eq.t1')).toBe(true)
  // a new web check-in arrives
  f.table('attendance_events', {
    data: [ev({ id: 'v9', employee_id: 'e6', server_time: at('10:40'), channel: 'web' }), ...EVENTS],
    error: null,
  })
  act(() => calls[0]![2]())
  const feed = screen.getByRole('region', { name: 'آخر التسجيلات' })
  await waitFor(() => expect(within(feed).getAllByRole('listitem')).toHaveLength(7), { timeout: 3000 })
  expect(within(within(feed).getAllByRole('listitem')[0]!).getByText('ويب')).toBeInTheDocument()
  unmount()
  expect(f.client.removeChannel).toHaveBeenCalledWith(f.channel)
})

test('site picker → URL; tab switch → URL', async () => {
  const user = userEvent.setup()
  const { router } = setup()
  await screen.findByText('ليلى إبراهيم')
  expect(screen.getByRole('combobox', { name: 'الموقع' })).toHaveValue('s1')
  expect(screen.getByRole('heading', { name: 'المقر · دائرة 100 م' })).toBeInTheDocument()
  await user.selectOptions(screen.getByRole('combobox', { name: 'الموقع' }), 's2')
  expect(router.state.location.search).toBe('?site=s2')
  expect(await screen.findByRole('heading', { name: 'فرع المعادي · دائرة 150 م' })).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: /السجل الشهري/ }))
  expect(router.state.location.search).toContain('tab=monthly')
  expect(screen.queryByRole('combobox', { name: 'الموقع' })).toBeNull()
})

test('monthly log: one row per employee with totals', async () => {
  setup('/hr/attendance?tab=monthly', (f) => {
    f.table('attendance_days', {
      data: [
        { employee_id: 'e1', status: 'late', late_minutes: 15, worked_minutes: 450, overtime_minutes: 0 },
        { employee_id: 'e1', status: 'present', late_minutes: 0, worked_minutes: 480, overtime_minutes: 60 },
        { employee_id: 'e6', status: 'absent', late_minutes: 0, worked_minutes: 0, overtime_minutes: 0 },
      ],
      error: null,
    })
  })
  const table = await screen.findByRole('table', { name: 'السجل الشهري' })
  const row = (await within(table).findByText('ليلى إبراهيم')).closest('tr')!
  expect(within(row).getByText('15')).toBeInTheDocument()
  expect(within(row).getByText('15 س 30 د')).toBeInTheDocument()
  expect(within(row).getByText('1 س 0 د')).toBeInTheDocument()
  expect(within(table).getByText('أحمد سمير')).toBeInTheDocument()
})

test('regularizations: approve with optional note, reject needs a note → decide_regularization', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/attendance?tab=regularizations', (f) => {
    f.table('regularization_requests', {
      data: [
        {
          id: 'r1',
          employee_id: 'e1',
          work_date: today,
          requested_in: at('09:00'),
          requested_out: at('17:00'),
          reason: 'نسيت أسجل',
          status: 'pending_hr',
          created_at: at('18:00'),
        },
      ],
      error: null,
    })
    f.rpc('decidable_regularizations', { data: ['r1'], error: null })
    f.rpc('decide_regularization', { data: {}, error: null })
  })
  expect(await screen.findByText(/نسيت أسجل/)).toBeInTheDocument()
  expect(await screen.findByRole('tab', { name: 'التصحيحات · 1' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'رفض — ليلى إبراهيم' }))
  const dlg = await screen.findByRole('dialog')
  const confirm = within(dlg)
    .getAllByRole('button')
    .find((b) => b.textContent === 'رفض')!
  expect(confirm).toBeDisabled()
  await user.type(within(dlg).getByRole('textbox'), 'مفيش دليل')
  await user.click(confirm)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(f.calls.find((c) => c.rpc === 'decide_regularization')?.args[0]).toEqual({
    p_request: 'r1',
    p_approve: false,
    p_note: 'مفيش دليل',
  })
})

test('exceptions: out-of-zone web check-in → approve → decide_attendance_exception', async () => {
  const user = userEvent.setup()
  const { f } = setup('/hr/attendance?tab=exceptions', (f) => {
    f.table('attendance_events', {
      data: [
        {
          id: 'x1',
          employee_id: 'e2',
          kind: 'in',
          server_time: at('09:47'),
          distance_m: 380,
          site_id: 's1',
          exception_reason: 'عند العميل',
          channel: 'web',
        },
      ],
      error: null,
    })
    f.rpc('decidable_exceptions', { data: ['x1'], error: null })
    f.rpc('decide_attendance_exception', { data: {}, error: null })
  })
  expect(await screen.findByText(/عند العميل/)).toBeInTheDocument()
  expect(screen.getByText('380 م من المقر')).toBeInTheDocument()
  expect(screen.getByText('ويب')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'موافقة — منى خالد' }))
  const dlg = await screen.findByRole('dialog')
  await user.click(
    within(dlg)
      .getAllByRole('button')
      .find((b) => b.textContent === 'موافقة')!,
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(f.calls.find((c) => c.rpc === 'decide_attendance_exception')?.args[0]).toEqual({
    p_event: 'x1',
    p_approve: true,
    p_note: null,
  })
})

test('English: LTR copy and names', async () => {
  setLang('en')
  setup()
  expect(await screen.findByRole('heading', { level: 1, name: 'Attendance' })).toBeInTheDocument()
  expect(await screen.findByText('Laila Ibrahim')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: /Live/ })).toHaveAttribute('aria-selected', 'true')
})

test('exceptions: buttons only on what the server lets this person decide (not their own — D22)', async () => {
  const f = createFakeSupabase()
  fake.current = f
  const x = (id: string, employee_id: string) => ({
    id,
    employee_id,
    kind: 'in',
    server_time: at('09:47'),
    distance_m: 380,
    site_id: 's1',
    exception_reason: `سبب ${id}`,
    channel: 'web',
  })
  f.table('site_list', { data: SITES, error: null })
  f.table('attendance_events', { data: [x('x1', 'e2'), x('x2', 'e3')], error: null })
  f.table('employee_directory', {
    data: PEOPLE,
    error: null,
  })
  f.rpc('decidable_exceptions', { data: ['x2'], error: null })
  renderWithProviders(<LiveAttendancePage />, {
    session: { ...hrSession, employeeId: 'e2' },
    path: '/hr/attendance?tab=exceptions',
    routes: [{ path: '/hr/attendance', element: <LiveAttendancePage /> }],
  })
  expect(await screen.findByText(/سبب x1/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'موافقة — منى خالد' })).toBeNull()
  expect(screen.getByRole('button', { name: 'موافقة — شريف عماد' })).toBeInTheDocument()
})
