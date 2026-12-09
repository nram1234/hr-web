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
import { DepartmentsTab } from './DepartmentsTab'
import { departmentErrors, departmentPayload, newDepartment } from './departments'

const ROWS = [
  { id: 'd1', name_ar: 'المبيعات', name_en: 'Sales', min_presence: 2, active: true, employees: [{ count: 4 }] },
  { id: 'd2', name_ar: 'التصميم', name_en: null, min_presence: null, active: true, employees: [{ count: 0 }] },
]

beforeEach(() => {
  setLang('ar')
  fake.current = createFakeSupabase()
  fake.current.table('departments', { data: ROWS, error: null })
})
const writes = () => fake.current!.calls.filter((c) => c.table === 'departments' && (c.op === 'insert' || c.op === 'update'))

describe('DepartmentsTab', () => {
  it('lists departments with staff count and minimum present', async () => {
    renderWithProviders(<DepartmentsTab readOnly={false} />, { session: hrSession })
    const table = await screen.findByRole('table', { name: 'الأقسام' })
    await within(table).findByText('المبيعات')
    expect(within(table).getAllByText('4').length).toBeGreaterThan(0)
    expect(within(table).getByText('من غير حد')).toBeInTheDocument()
  })

  it('adds a department for the own tenant and refuses a duplicate name', async () => {
    renderWithProviders(<DepartmentsTab readOnly={false} />, { session: hrSession })
    await screen.findByText('المبيعات')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'إضافة قسم' }))
    const dlg = await screen.findByRole('dialog', { name: 'إضافة قسم' })
    await user.type(within(dlg).getByLabelText('اسم القسم'), 'المبيعات')
    await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
    expect(await within(dlg).findByText('في قسم بنفس الاسم.')).toBeInTheDocument()
    expect(writes()).toHaveLength(0)
    await user.clear(within(dlg).getByLabelText('اسم القسم'))
    await user.type(within(dlg).getByLabelText('اسم القسم'), 'الدعم الفني')
    await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
    await waitFor(() =>
      expect(writes()[0]).toMatchObject({
        op: 'insert',
        args: [{ name_ar: 'الدعم الفني', name_en: null, min_presence: null, active: true, tenant_id: 't1' }],
      }),
    )
  })

  it('deactivates instead of deleting and warns about current staff', async () => {
    renderWithProviders(<DepartmentsTab readOnly={false} />, { session: hrSession })
    await screen.findByText('المبيعات')
    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: /تعديل — المبيعات/ })[0]!)
    const dlg = await screen.findByRole('dialog', { name: 'تعديل القسم' })
    await user.click(within(dlg).getByRole('switch', { name: 'القسم شغّال' }))
    expect(within(dlg).getByText(/في 4 موظف/)).toBeInTheDocument()
    await user.click(within(dlg).getByRole('button', { name: 'حفظ التغييرات' }))
    await waitFor(() => expect(writes()[0]).toMatchObject({ op: 'update', args: [{ active: false }] }))
    expect(fake.current!.calls.some((c) => c.table === 'departments' && c.op === 'delete')).toBe(false)
  })

  it('read-only roles see no add / edit', async () => {
    renderWithProviders(<DepartmentsTab readOnly />, { session: hrSession })
    await screen.findByText('المبيعات')
    expect(screen.queryByRole('button', { name: 'إضافة قسم' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /تعديل/ })).not.toBeInTheDocument()
  })

  it('validates and builds the payload', () => {
    const d = { ...newDepartment(), name_ar: ' الإدارة ', name_en: ' ', min_presence: -1 }
    expect(departmentErrors(d, [])).toEqual({ min: 'errInvalidRequest' })
    expect(departmentErrors({ ...d, name_ar: 'ا', min_presence: 1 }, [])).toEqual({ name_ar: 'commonRequired' })
    expect(departmentPayload({ ...d, min_presence: 3 })).toEqual({
      name_ar: 'الإدارة',
      name_en: null,
      min_presence: 3,
      active: true,
    })
  })
})
