import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import { qk } from '@/lib/queryClient'
import { localDateKey } from '@/lib/format'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import { EmployeeFormDialog } from './EmployeeFormDialog'
import { InviteDialog } from './InviteDialog'
import { employeeSchema, emptyForm, toPayload, maxDate, possibleManagers } from './form'

const t = (k: string) => k
const me = { employeeId: 'e-hr', tenant: { id: 't1', timezone: 'Africa/Cairo', weekendDays: [5, 6] } }

function setup(ui: React.ReactElement, before?: (f: FakeSupabase) => void) {
  const f = createFakeSupabase()
  fake.current = f
  before?.(f)
  f.table('branches', { data: [{ id: 'b1', name_ar: 'المقر', name_en: 'HQ' }], error: null })
  f.table('departments', { data: [{ id: 'd1', name_ar: 'الموبايل', name_en: 'Mobile' }], error: null })
  f.table('shifts', { data: [{ id: 's1', name_ar: 'صباحي', name_en: 'Morning' }], error: null })
  f.table('site_list', {
    data: [{ id: 'site1', name_ar: 'موقع العميل', name_en: 'Client site', kind: 'client' }],
    error: null,
  })
  const r = renderWithProviders(ui, { session: hrSession, queryData: [[qk('t1', 'me', hrSession.userId), me]] })
  return { f, ...r }
}

beforeEach(() => setLang('ar'))

test('schema: name required, email or phone, email/phone format, normalisation, payload columns', () => {
  const s = employeeSchema(t)
  const base = { ...emptyForm(), full_name_ar: 'منى خالد', gender: 'female' }
  const noGender = s.safeParse({ ...base, gender: '', email: 'a@b.co' }).error?.issues
  expect(noGender?.map((i) => [i.path.join('.'), i.message])).toEqual([['gender', 'commonRequired']])
  expect(s.safeParse(base).error?.issues.map((i) => i.message)).toContain('employeesEmailOrPhone')
  expect(s.safeParse({ ...base, email: 'nope' }).error?.issues[0]?.message).toBe('employeesInvalidEmail')
  expect(s.safeParse({ ...base, phone: '12' }).error?.issues[0]?.message).toBe('webEmpInvalidPhone')
  expect(s.safeParse({ ...base, full_name_ar: ' ', phone: '01012345678' }).error?.issues[0]?.message).toBe(
    'commonRequired',
  )
  const ok = s.parse({ ...base, email: ' Mona@X.com ', phone: '+20 100 123 4567', hybrid_schedule: { sun: 'remote' } })
  expect(ok).toMatchObject({ email: 'mona@x.com', phone: '+201001234567', department_id: null, full_name_en: null })
  const p = toPayload(ok)
  expect(p.hybrid_schedule).toBeNull() // office employee → no schedule
  expect(p.gender).toBe('female')
  expect(Object.keys(p)).not.toContain('user_id')
  expect(Object.keys(p)).not.toContain('tenant_id')
})

test('new employee: validation messages, hybrid days skip the weekend, field sites, insert + sites sync', async () => {
  const onSaved = vi.fn()
  const { f } = setup(<EmployeeFormDialog id={null} onClose={() => {}} onSaved={onSaved} />)
  f.table(
    'employees',
    { data: [{ id: 'm1', full_name_ar: 'محمد علي', full_name_en: 'Mohamed Ali' }], error: null },
    { data: { id: 'new1' }, error: null },
  )
  const dlg = await screen.findByRole('dialog', { name: 'موظف جديد' })
  await userEvent.click(await within(dlg).findByRole('button', { name: 'حفظ التغييرات' }))
  expect(await within(dlg).findAllByText('مطلوب')).toHaveLength(2) // name + gender
  expect(within(dlg).getAllByText('لازم إيميل أو موبايل').length).toBeGreaterThan(0)

  await userEvent.type(within(dlg).getByLabelText('الاسم بالعربي'), 'منى خالد')
  await userEvent.type(within(dlg).getByLabelText('الإيميل'), 'mona@niletech.test')
  await userEvent.selectOptions(within(dlg).getByLabelText('نوع العمل'), 'hybrid')
  const days = await within(dlg).findAllByRole('button', { name: /: مكتب$/ })
  expect(days).toHaveLength(5) // Sun–Thu; Fri/Sat are the tenant weekend
  await userEvent.click(days[1]!)
  expect(within(dlg).getAllByRole('button', { name: /: بيت$/ })).toHaveLength(1)
  await userEvent.click(within(dlg).getByLabelText('موقع العميل'))
  await userEvent.selectOptions(within(dlg).getByLabelText('القسم'), 'd1')
  await userEvent.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(onSaved).not.toHaveBeenCalled() // gender is required on the hire form
  await userEvent.selectOptions(within(dlg).getByLabelText('النوع'), 'female')
  await userEvent.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('new1'))
  const insert = f.calls.find((c) => c.table === 'employees' && c.op === 'insert')!.args[0] as Record<string, unknown>
  expect(insert).toMatchObject({
    tenant_id: 't1',
    status: 'invited',
    full_name_ar: 'منى خالد',
    email: 'mona@niletech.test',
    work_type: 'hybrid',
    department_id: 'd1',
    gender: 'female',
    hybrid_schedule: { sun: 'office', mon: 'remote', tue: 'office', wed: 'office', thu: 'office' },
  })
  expect(f.calls.some((c) => c.table === 'employee_sites' && c.op === 'delete')).toBe(true)
  expect(f.calls.find((c) => c.table === 'employee_sites' && c.op === 'insert')!.args[0]).toEqual([
    { tenant_id: 't1', employee_id: 'new1', site_id: 'site1' },
  ])
})

test('edit: loads the row and sites, shows status, updates by id', async () => {
  const row = {
    full_name_ar: 'كريم مجدي',
    full_name_en: 'Karim Magdy',
    email: 'karim@niletech.test',
    phone: null,
    employee_no: 'NT-9',
    job_title: null,
    department_id: 'd1',
    branch_id: null,
    manager_id: null,
    shift_id: 's1',
    work_type: 'office',
    hybrid_schedule: null,
    hired_at: '2024-02-01',
    gender: 'male',
    status: 'active',
  }
  const { f } = setup(<EmployeeFormDialog id="e9" onClose={() => {}} />, (f) => {
    f.table('employees', { data: row, error: null }, { data: [], error: null }, { data: null, error: null })
    f.table('employee_sites', { data: [], error: null })
  })
  const dlg = await screen.findByRole('dialog', { name: 'تعديل بيانات الموظف' })
  expect(await within(dlg).findByDisplayValue('كريم مجدي')).toBeInTheDocument()
  await userEvent.selectOptions(within(dlg).getByLabelText('الحالة'), 'suspended')
  await userEvent.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'employees' && c.op === 'update')).toBe(true))
  const upd = f.calls.find((c) => c.table === 'employees' && c.op === 'update')!.args[0] as Record<string, unknown>
  expect(upd).toMatchObject({ status: 'suspended', employee_no: 'NT-9', hired_at: '2024-02-01', gender: 'male' })
  expect(
    f.calls.find((c, i, a) => c.table === 'employees' && c.op === 'eq' && a[i - 1]?.op === 'update')?.args,
  ).toEqual(['id', 'e9'])
})

test('edit after a page refresh: options arriving late still show the saved manager / department / shift', async () => {
  const row = {
    full_name_ar: 'كريم مجدي',
    full_name_en: null,
    email: 'karim@niletech.test',
    phone: null,
    employee_no: null,
    job_title: null,
    department_id: 'd1',
    branch_id: 'b1',
    manager_id: 'm1',
    shift_id: 's1',
    work_type: 'office',
    hybrid_schedule: null,
    hired_at: null,
    gender: 'male',
    status: 'active',
  }
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const { f } = setup(<EmployeeFormDialog id="e9" onClose={() => {}} />, (f) => {
    f.table(
      'employees',
      { data: row, error: null },
      { data: [{ id: 'm1', full_name_ar: 'محمد علي', full_name_en: 'Mohamed Ali' }], error: null },
    )
    f.table('employee_sites', { data: [], error: null })
    // cold cache: the shift options answer after the employee row
    const from = f.client.from.bind(f.client)
    f.client.from = ((t: string) => {
      const b = from(t) as unknown as { then: (res: unknown, rej?: unknown) => Promise<unknown> }
      if (t === 'shifts') {
        const then = b.then.bind(b)
        b.then = (res, rej) => gate.then(() => then(res, rej))
      }
      return b
    }) as unknown as typeof f.client.from
  })
  const dlg = await screen.findByRole('dialog', { name: 'تعديل بيانات الموظف' })
  await waitFor(() => expect(f.calls.some((c) => c.table === 'employees' && c.op === 'eq')).toBe(true))
  expect(within(dlg).queryByLabelText('الوردية')).toBeNull() // waits for the options instead of showing "—"
  release()
  expect(await within(dlg).findByLabelText('الوردية')).toHaveValue('s1')
  expect(within(dlg).getByLabelText('المدير')).toHaveValue('m1')
  expect(within(dlg).getByLabelText('القسم')).toHaveValue('d1')
  expect(within(dlg).getByLabelText('الفرع')).toHaveValue('b1')
})

test('invite: function not deployed (404) → calm message; English copy', async () => {
  setLang('en')
  const { f } = setup(<InviteDialog onClose={() => {}} />)
  f.table('employees', {
    data: [{ id: 'e1', full_name_ar: 'نور عادل', full_name_en: 'Nour Adel', email: 'nour@x.test', phone: null }],
    error: null,
  })
  f.client.functions.invoke.mockResolvedValueOnce({
    data: null,
    error: new FunctionsHttpError(new Response(null, { status: 404 })),
  } as never)
  const dlg = await screen.findByRole('dialog', { name: 'Invite by email' })
  expect(await within(dlg).findByText('Nour Adel')).toBeInTheDocument()
  await userEvent.click(within(dlg).getByRole('button', { name: 'Send 1 invites' }))
  expect(await within(dlg).findByText(/available on the server yet/i)).toBeInTheDocument()
  expect(f.client.functions.invoke).toHaveBeenCalledWith(
    'invite-employees',
    expect.objectContaining({ body: expect.objectContaining({ employee_ids: ['e1'] }) }),
  )
})

test('mobile typed with Arabic digits is accepted and stored with Western digits', () => {
  const s = employeeSchema(t)
  const v = { ...emptyForm(), full_name_ar: 'منى خالد', gender: 'female', phone: '٠١٠١٢٣٤٥٦٧٨' }
  expect(s.parse(v).phone).toBe('01012345678')
  expect(s.safeParse({ ...v, phone: '٠١٠أ' }).success).toBe(false)
})

test('terminated: asks for the last day (today by default), not before the hire date; cleared when back', async () => {
  const s = employeeSchema(t)
  const base = { ...emptyForm(), full_name_ar: 'منى خالد', gender: 'female', email: 'a@b.co', hired_at: '2026-03-01' }
  const issue = (ended_on: string) => s.safeParse({ ...base, status: 'terminated', ended_on }).error?.issues[0]?.message
  expect(issue('')).toBe('commonRequired')
  expect(issue('2026-02-01')).toBe('errEndedBeforeHired')
  expect(issue('2026-02-28')).toBeUndefined() // never started
  expect(s.safeParse({ ...base, status: 'active', ended_on: '' }).success).toBe(true)

  const row = { ...toPayload(s.parse(base)), work_type: 'office', status: 'active', ended_on: null }
  const { f } = setup(<EmployeeFormDialog id="e9" onClose={() => {}} />, (f) => {
    f.table('employees', { data: row, error: null }, { data: [], error: null }, { data: null, error: null })
    f.table('employee_sites', { data: [], error: null })
  })
  const dlg = await screen.findByRole('dialog', { name: 'تعديل بيانات الموظف' })
  const status = await within(dlg).findByLabelText('الحالة')
  expect(within(dlg).queryByLabelText('آخر يوم شغل')).toBeNull()
  await userEvent.selectOptions(status, 'terminated')
  const day = within(dlg).getByLabelText('آخر يوم شغل')
  expect(day).toHaveValue(localDateKey(new Date(), 'Africa/Cairo'))
  await userEvent.clear(day)
  await userEvent.type(day, '2026-12-10')
  await userEvent.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  await waitFor(() => expect(f.calls.some((c) => c.table === 'employees' && c.op === 'update')).toBe(true))
  expect(f.calls.find((c) => c.table === 'employees' && c.op === 'update')!.args[0]).toMatchObject({
    status: 'terminated',
    ended_on: '2026-12-10',
  })
})

test('schema: lengths and dates have limits', () => {
  const s = employeeSchema(t)
  const base = { ...emptyForm(), full_name_ar: 'منى خالد', gender: 'female', email: 'a@b.co' }
  const msg = (o: object) => s.safeParse({ ...base, ...o }).error?.issues.map((i) => `${i.path.join('.')} ${i.message}`)
  expect(msg({ full_name_ar: 'ا'.repeat(121) })).toEqual(['full_name_ar employeesTooLong'])
  expect(msg({ full_name_ar: 'ا'.repeat(120), job_title: 'a'.repeat(121), employee_no: '1'.repeat(41) })).toEqual([
    'employee_no employeesTooLong',
    'job_title employeesTooLong',
  ])
  expect(msg({ hired_at: '2099-01-01' })).toEqual(['hired_at employeesDateRange'])
  expect(msg({ hired_at: '0202-01-01' })).toEqual(['hired_at employeesDateRange'])
  expect(msg({ hired_at: '2024-02-29' })).toBeUndefined()
  expect(maxDate(new Date('2026-12-23T10:00:00Z'))).toBe('2027-12-23')
  expect(maxDate(new Date('2028-02-29T10:00:00Z'))).toBe('2029-02-28')
})

test('manager list leaves out the person and everyone below them', () => {
  const m = (id: string, manager_id: string | null) => ({ id, manager_id, name_ar: id, name_en: null })
  const all = [m('c', 'b'), m('b', 'a'), m('a', null), m('d', null)]
  const ids = (id: string | null) => possibleManagers(all, id).map((x) => x.id)
  expect(ids('a')).toEqual(['d'])
  expect(ids('b')).toEqual(['a', 'd'])
  expect(ids(null)).toEqual(['c', 'b', 'a', 'd'])
  expect(possibleManagers([m('x', 'y'), m('y', 'x')], 'x')).toEqual([])
})
