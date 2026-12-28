import { fireEvent, screen, waitFor, within } from '@testing-library/react'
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
import { clampRadius, ewkt, newSite, siteErrors, sitePayload } from './api'

const SITES = [
  {
    id: 's1',
    branch_id: 'b1',
    name_ar: 'المقر · القاهرة الجديدة',
    name_en: 'HQ',
    kind: 'branch',
    lat: 30.0285,
    lng: 31.4913,
    radius_m: 100,
    client_name: null,
    allowed_methods: ['gps', 'wifi'],
    out_of_zone_policy: null,
    accuracy_limit_m: null,
    active: true,
  },
  {
    id: 's2',
    branch_id: null,
    name_ar: 'رُكن ماركت',
    name_en: null,
    kind: 'client',
    lat: 30.01,
    lng: 31.45,
    radius_m: 150,
    client_name: 'رُكن',
    allowed_methods: ['gps'],
    out_of_zone_policy: 'reject',
    accuracy_limit_m: 80,
    active: false,
  },
]
const DEFAULTS = { radius_m: 100, accuracy_limit_m: 50, out_of_zone_policy: 'exception' as const }

function setup(path = '/hr/settings', session = hrSession, before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  f.table('site_list', { data: SITES, error: null })
  f.table('branches', { data: [{ id: 'b1', name_ar: 'المقر', name_en: 'HQ' }], error: null })
  f.table('departments', { data: [], error: null })
  f.table('sites', { data: { id: 'new-id' }, error: null })
  before?.(f)
  const r = renderWithProviders(<SettingsPage />, {
    session,
    path,
    routes: [{ path: '/hr/settings', element: <SettingsPage /> }],
  })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('helpers: EWKT is lng lat, radius snaps to 50–300 by 10, validation, payload', () => {
  expect(ewkt(30.1, 31.2)).toBe('SRID=4326;POINT(31.2 30.1)')
  expect([clampRadius(10), clampRadius(104), clampRadius(999)]).toEqual([50, 100, 300])
  const draft = newSite(DEFAULTS, { lat: 30, lng: 31 })
  expect(siteErrors(draft)).toEqual({ name_ar: 'commonRequired' })
  expect(siteErrors({ ...draft, name_ar: 'فرع', kind: 'branch' })).toEqual({ branch_id: 'commonRequired' })
  expect(siteErrors({ ...draft, name_ar: 'x y', lat: 95 }).coords).toBe('webCoordsInvalid')
  expect(siteErrors({ ...draft, name_ar: 'x y', accuracy_limit_m: 2 }).accuracy).toBe('webAccuracyInvalid')
  expect(sitePayload({ ...draft, name_ar: ' عميل ', kind: 'client', client_name: ' ', branch_id: 'b1' })).toMatchObject(
    {
      name_ar: 'عميل',
      branch_id: null,
      client_name: null,
      location: 'SRID=4326;POINT(31 30)',
      radius_m: 100,
      allowed_methods: ['gps'],
    },
  )
})

test('shell: title, tabs in the URL; sites list with meta, paused marker, first site opened', async () => {
  const user = userEvent.setup()
  const { router } = setup()
  expect(await screen.findByRole('heading', { level: 1, name: 'الإعدادات' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'المواقع والدوائر' })).toHaveAttribute('aria-selected', 'true')
  expect(await screen.findByRole('heading', { name: 'المواقع · 2' })).toBeInTheDocument()
  const list = screen.getByRole('list', { name: 'المواقع والدوائر' })
  expect(within(list).getByRole('button', { name: /المقر · القاهرة الجديدة/ })).toHaveAttribute('aria-pressed', 'true')
  expect(within(list).getByText('فرع · 100 م')).toBeInTheDocument()
  expect(within(list).getByLabelText('الموقع موقوف')).toBeInTheDocument()
  // editor values
  expect(screen.getByRole('slider', { name: /نصف قطر الدائرة · 100 متر/ })).toHaveValue('100')
  expect(screen.getByLabelText('خط العرض')).toHaveValue('30.028500')
  expect(screen.getByRole('switch', { name: 'Wi-Fi الشركة' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('radio', { name: 'قبوله كاستثناء بموافقة المدير' })).toBeChecked()
  expect(screen.getByText('حاليًا ماشي على إعداد الشركة')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'حفظ التغييرات' })).toBeDisabled()
  await user.click(within(list).getByRole('button', { name: /رُكن ماركت/ }))
  expect(router.state.location.search).toBe('?site=s2')
  expect(await screen.findByRole('radio', { name: 'رفض التسجيل' })).toBeChecked()
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
    'المواقع والدوائر',
    'الأقسام',
    'الورديات',
    'سياسات الإجازات',
    'الصلاحيات',
  ])
  await user.click(screen.getByRole('tab', { name: 'الورديات' }))
  expect(router.state.location.search).toBe('?tab=shifts')
})

test('edit: radius + method + policy + coordinates → update sites with EWKT', async () => {
  const user = userEvent.setup()
  const { f } = setup()
  const slider = await screen.findByRole('slider', { name: /نصف قطر/ })
  fireEvent.change(slider, { target: { value: '150' } })
  expect(screen.getByRole('slider', { name: /نصف قطر الدائرة · 150 متر/ })).toBeInTheDocument()
  await user.click(screen.getByRole('switch', { name: 'QR كود على الباب' }))
  await user.click(screen.getByRole('radio', { name: 'رفض التسجيل' }))
  const lat = screen.getByLabelText('خط العرض')
  await user.clear(lat)
  await user.type(lat, '30.03')
  await user.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'sites' && c.op === 'update')).toBe(true))
  expect(f.calls.find((c) => c.table === 'sites' && c.op === 'update')!.args[0]).toMatchObject({
    radius_m: 150,
    allowed_methods: ['gps', 'wifi', 'qr'],
    out_of_zone_policy: 'reject',
    location: 'SRID=4326;POINT(31.4913 30.03)',
    branch_id: 'b1',
  })
  expect(f.calls.some((c) => c.table === 'sites' && c.op === 'eq' && c.args[0] === 'id' && c.args[1] === 's1')).toBe(
    true,
  )
})

test('the only method left cannot be switched off', async () => {
  setup('/hr/settings?site=s2')
  expect(await screen.findByRole('switch', { name: 'GPS داخل الدائرة' })).toBeDisabled()
})

test('new site: validation first, then insert with tenant; URL follows the new id', async () => {
  const user = userEvent.setup()
  const { f, router } = setup('/hr/settings?site=new')
  expect(await screen.findByRole('heading', { name: 'موقع جديد' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  expect(await screen.findByText('مطلوب')).toBeInTheDocument()
  expect(f.calls.some((c) => c.table === 'sites' && c.op === 'insert')).toBe(false)
  await user.type(screen.getByLabelText('اسم الموقع'), 'مستشفى النيل')
  await user.type(screen.getByLabelText('اسم العميل'), 'مستشفى النيل')
  await user.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'sites' && c.op === 'insert')).toBe(true))
  expect(f.calls.find((c) => c.table === 'sites' && c.op === 'insert')!.args[0]).toMatchObject({
    tenant_id: 't1',
    name_ar: 'مستشفى النيل',
    kind: 'client',
    radius_m: 100,
    out_of_zone_policy: null,
  })
  await waitFor(() => expect(router.state.location.search).toBe('?site=new-id'))
})

test('read-only role: no add, no save, inputs disabled', async () => {
  setup('/hr/settings', { ...hrSession, roles: ['employee', 'executive'] })
  expect(await screen.findByRole('heading', { name: 'المواقع · 2' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '+ موقع' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'حفظ التغييرات' })).toBeNull()
  expect(screen.getByLabelText('اسم الموقع')).toBeDisabled()
})

test('English', async () => {
  setLang('en')
  setup()
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  expect(await screen.findByRole('switch', { name: /Wi-Fi/ })).toBeInTheDocument()
})

const branchCalls = (f: FakeSupabase) => f.calls.filter((c) => c.table === 'branches')
const firstSite = (site: { data: unknown; error: unknown }) => (f: FakeSupabase) => {
  f.table('site_list', { data: [], error: null })
  f.table('branches', { data: [], error: null }, { data: { id: 'b-new' }, error: null }, { data: null, error: null })
  f.table('sites', site)
}

test('first site of a company: a branch by default, created with the site', async () => {
  const { f, router } = setup('/hr/settings?site=new', hrSession, firstSite({ data: { id: 'new-id' }, error: null }))
  await waitFor(() => expect(screen.getByLabelText('الفرع')).toHaveValue('new'))
  await userEvent.type(screen.getByLabelText('اسم الموقع'), 'المقر')
  await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  // not where the map happens to start
  expect(await screen.findByText(/حدد مكان الموقع/)).toBeInTheDocument()
  expect(branchCalls(f).some((c) => c.op === 'insert')).toBe(false)
  fireEvent.change(screen.getByLabelText('خط العرض'), { target: { value: '30.1' } })
  await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(router.state.location.search).toBe('?site=new-id'))
  expect(branchCalls(f).find((c) => c.op === 'insert')!.args[0]).toEqual({
    tenant_id: 't1',
    name_ar: 'المقر',
    name_en: null,
  })
  expect(f.calls.find((c) => c.table === 'sites' && c.op === 'insert')!.args[0]).toMatchObject({
    kind: 'branch',
    branch_id: 'b-new',
  })
  expect(branchCalls(f).some((c) => c.op === 'delete')).toBe(false)
})

test('the site is refused: its new branch is taken back', async () => {
  const { f } = setup(
    '/hr/settings?site=new',
    hrSession,
    firstSite({ data: null, error: { code: '42501', message: 'denied' } }),
  )
  await waitFor(() => expect(screen.getByLabelText('الفرع')).toHaveValue('new'))
  await userEvent.type(screen.getByLabelText('اسم الموقع'), 'المقر')
  await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  // not where the map happens to start
  expect(await screen.findByText(/حدد مكان الموقع/)).toBeInTheDocument()
  expect(branchCalls(f).some((c) => c.op === 'insert')).toBe(false)
  fireEvent.change(screen.getByLabelText('خط العرض'), { target: { value: '30.1' } })
  await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(branchCalls(f).some((c) => c.op === 'delete')).toBe(true))
  expect(
    branchCalls(f)
      .filter((c) => c.op === 'eq')
      .at(-1)!.args,
  ).toEqual(['id', 'b-new'])
})
