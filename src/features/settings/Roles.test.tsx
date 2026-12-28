import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, hrSession, setLang } from '@/test/utils'
import type { AppSession } from '@/lib/auth'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import { RolesTab } from './RolesTab'
import { singleApprover, type RolePerson } from './roles'

const p = (id: string, name: string, over: Partial<RolePerson> = {}): RolePerson => ({
  employee_id: id, full_name_ar: name, full_name_en: null, job_title: null, status: 'active', has_account: true, roles: [], ...over,
})
const HR = p('e-hr', 'هالة', { roles: ['hr', 'company_admin'] })
const PEOPLE = [
  HR,
  p('e2', 'منى', { roles: ['team_lead'] }),
  p('e3', 'كريم'),
  p('e4', 'نور', { has_account: false, status: 'invited' }),
  p('e5', 'سامي', { status: 'suspended', roles: ['executive'] }),
  p('e6', 'علي', { status: 'suspended' }),
]
const admin: AppSession = { ...hrSession, roles: ['employee', 'hr', 'company_admin'] }
const sent = () => fake.current!.calls.filter((c) => c.rpc === 'set_user_roles').map((c) => c.args[0])

beforeEach(() => {
  setLang('ar')
  fake.current = createFakeSupabase()
  fake.current.rpc('company_roles', { data: PEOPLE, error: null })
})

test('lists people with roles; own row can’t be edited; warns about the only HR person', async () => {
  renderWithProviders(<RolesTab />, { session: admin })
  const table = await screen.findByRole('table', { name: 'الصلاحيات' })
  await within(table).findByText('منى')
  expect(within(table).queryByText('كريم')).toBeNull()
  expect(screen.queryByRole('button', { name: 'تعديل — هالة' })).toBeNull()
  expect(screen.getByRole('button', { name: 'تعديل — منى' })).toBeInTheDocument()
  expect(screen.getByText(/هالة بس معاه صلاحيات.*ولا يوافق على إجازته/)).toBeInTheDocument() // the executive is suspended
})

test('gives a role: only active people with an account, pay warning, exact payload', async () => {
  renderWithProviders(<RolesTab />, { session: admin })
  const user = userEvent.setup()
  await screen.findByText('منى')
  await user.click(screen.getByRole('button', { name: 'صلاحيات لشخص' }))
  const dlg = await screen.findByRole('dialog')
  const person = within(dlg).getByLabelText('الموظف')
  expect(within(person).getAllByRole('option').map((o) => o.textContent)).toEqual(['اختار موظف', 'كريم'])
  const save = within(dlg).getByRole('button', { name: 'حفظ التغييرات' })
  await user.click(within(dlg).getByRole('checkbox', { name: 'موارد بشرية' }))
  expect(save).toBeDisabled() // nobody chosen yet
  await user.selectOptions(person, 'e3')
  expect(within(dlg).getByText(/كريم هيشوف مرتبات كل الموظفين/)).toBeInTheDocument()
  fake.current!.rpc('set_user_roles', { data: ['hr'], error: null })
  await user.click(save)
  await waitFor(() => expect(sent()).toEqual([{ p_employee: 'e3', p_roles: ['hr'] }]))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('takes every role back with a warning; a refusal keeps the dialog open with its own text', async () => {
  renderWithProviders(<RolesTab />, { session: admin })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'تعديل — منى' }))
  const dlg = await screen.findByRole('dialog', { name: 'صلاحيات منى' })
  expect(within(dlg).getByRole('button', { name: 'حفظ التغييرات' })).toBeDisabled() // nothing changed
  await user.click(within(dlg).getByRole('checkbox', { name: 'مدير مباشر' }))
  expect(within(dlg).getByText(/هيبقى موظف عادي/)).toBeInTheDocument()
  fake.current!.rpc('set_user_roles', { data: null, error: { code: '42501', message: 'own_roles' } })
  await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
  expect(await within(dlg).findByRole('alert')).toHaveTextContent('مينفعش تغيّر صلاحياتك بنفسك')
  expect(sent()).toEqual([{ p_employee: 'e2', p_roles: [] }])
})

test('someone suspended can only lose roles', async () => {
  renderWithProviders(<RolesTab />, { session: admin })
  await userEvent.click(await screen.findByRole('button', { name: 'تعديل — سامي' }))
  const dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByRole('checkbox', { name: 'إدارة عليا' })).toBeEnabled()
  expect(within(dlg).getByRole('checkbox', { name: 'موارد بشرية' })).toBeDisabled()
})

test('HR and executives only read', async () => {
  renderWithProviders(<RolesTab />, { session: hrSession })
  await screen.findByText('منى')
  expect(screen.queryByRole('button', { name: /تعديل|صلاحيات لشخص/ })).toBeNull()
  expect(screen.getByText(/مسؤول الشركة بس يقدر يغيّر/)).toBeInTheDocument()
})

test('single approver: covered by an executive or a second HR person', () => {
  expect(singleApprover(PEOPLE)).toEqual({ person: HR, leaveCovered: false })
  expect(singleApprover([HR, p('x', 'x', { roles: ['executive'] })])).toEqual({ person: HR, leaveCovered: true })
  expect(singleApprover([HR, p('x', 'x', { roles: ['hr'] })])).toBeNull()
  expect(singleApprover([HR, p('x', 'x', { roles: ['hr'], has_account: false })])).not.toBeNull()
  expect(singleApprover([])).toBeNull()
})
