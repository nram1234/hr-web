import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderWithProviders, employeeSession, saSession, setLang } from '@/test/utils'

const fake = vi.hoisted(() => ({ current: null as FakeSupabase | null }))
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return fake.current!.client
  },
}))
import AccountPage from './AccountPage'
import { passwordStrength } from './api'

type AuthFake = FakeSupabase['client']['auth'] & {
  updateUser: ReturnType<typeof vi.fn>
  getUser: ReturnType<typeof vi.fn>
  signOut: ReturnType<typeof vi.fn>
}

function setup(updateError: unknown = null, session = employeeSession) {
  fake.current = createFakeSupabase()
  const auth = fake.current.client.auth as AuthFake
  auth.updateUser = vi.fn(async () => ({ data: { user: {} }, error: updateError }))
  auth.getUser = vi.fn(async () => ({
    data: { user: { email: 'ahmed@riyada.test', phone: '', last_sign_in_at: '2026-12-09T07:30:00Z', created_at: '' } },
    error: null,
  }))
  auth.signOut = vi.fn(async () => ({ error: null }))
  fake.current.table('employees', {
    data: {
      full_name_ar: 'أحمد سمير',
      full_name_en: 'Ahmed Samir',
      job_title: 'محاسب',
      work_type: 'office',
      department: { name_ar: 'المالية', name_en: 'Finance' },
    },
    error: null,
  })
  fake.current.table('tenants', {
    data: {
      id: 't1',
      name: 'ريادة',
      name_en: 'Riyada',
      code: 'RIYADA',
      timezone: 'Africa/Cairo',
      weekend_days: [5, 6],
      settings: {},
    },
    error: null,
  })
  const signOut = vi.fn(async () => {})
  renderWithProviders(<AccountPage />, { session, signOut })
  return { auth, signOut }
}

async function fill(current: string, next: string, confirm = next) {
  const user = userEvent.setup()
  if (current) await user.type(screen.getByLabelText('كلمة السر الحالية'), current)
  if (next) await user.type(screen.getByLabelText('كلمة السر الجديدة'), next)
  if (confirm) await user.type(screen.getByLabelText('أكّد كلمة السر'), confirm)
  await user.click(screen.getByRole('button', { name: 'تغيير كلمة السر' }))
}

beforeEach(() => setLang('ar'))

describe('AccountPage', () => {
  it('shows the profile from the server: name, company, read-only email, roles', async () => {
    setup()
    expect(await screen.findByText('أحمد سمير')).toBeInTheDocument()
    expect(screen.getByText('محاسب · المالية')).toBeInTheDocument()
    expect(await screen.findByText('ahmed@riyada.test')).toBeInTheDocument()
    expect(screen.getByText('موظف')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /البريد/ })).not.toBeInTheDocument()
  })

  it('labels a platform admin as such', async () => {
    setup(null, saSession)
    expect(await screen.findByText('مدير المنصة')).toBeInTheDocument()
  })

  it('changes the password with the current one, no email involved', async () => {
    const { auth } = setup()
    await fill('Old-pass-1', 'New-pass-2024!')
    await waitFor(() =>
      expect(auth.updateUser).toHaveBeenCalledWith({ password: 'New-pass-2024!', current_password: 'Old-pass-1' }),
    )
    expect(await screen.findByText(/استخدم الجديدة/)).toBeInTheDocument()
    expect(screen.getByLabelText('كلمة السر الحالية')).toHaveValue('')
  })

  it('shows the server refusal of a wrong current password on that field', async () => {
    setup({ name: 'AuthApiError', code: 'current_password_invalid', status: 400, message: 'x' })
    await fill('wrong-one', 'New-pass-2024!')
    expect(await screen.findByText('كلمة السر الحالية غلط.')).toBeInTheDocument()
  })

  it('rejects a short password, a mismatch and the same password before calling the server', async () => {
    const { auth } = setup()
    await fill('Old-pass-1', 'short', 'short')
    expect(await screen.findByText('كلمة السر لازم تكون 8 حروف على الأقل.')).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('كلمة السر الجديدة'))
    await userEvent.clear(screen.getByLabelText('أكّد كلمة السر'))
    await fill('', 'New-pass-2024!', 'New-pass-2025!')
    expect(await screen.findByText('كلمتين السر مش زي بعض.')).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('كلمة السر الجديدة'))
    await userEvent.clear(screen.getByLabelText('أكّد كلمة السر'))
    await fill('', 'Old-pass-1', 'Old-pass-1')
    expect(await screen.findByText('كلمة السر الجديدة لازم تكون مختلفة عن القديمة.')).toBeInTheDocument()
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('signs out when the session has expired', async () => {
    const { signOut } = setup({ name: 'AuthSessionMissingError', code: 'session_not_found', status: 403, message: 'x' })
    await fill('Old-pass-1', 'New-pass-2024!')
    await waitFor(() => expect(signOut).toHaveBeenCalledWith('expired'))
  })

  it('signs out of every device after confirming', async () => {
    const { auth } = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'خروج من كل الأجهزة' }))
    const buttons = await screen.findAllByRole('button', { name: 'خروج من كل الأجهزة' })
    await user.click(buttons[buttons.length - 1]!)
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: 'global' }))
  })
})

describe('passwordStrength', () => {
  it('scores length and variety, and flags obvious ones as weak', () => {
    expect(passwordStrength('')).toBe(0)
    expect(passwordStrength('Ab1!')).toBe(1)
    expect(passwordStrength('abcdefgh')).toBe(1)
    expect(passwordStrength('abcdefg1')).toBe(2)
    expect(passwordStrength('Abcdefgh12')).toBe(3)
    expect(passwordStrength('Abcdefgh12!x')).toBe(4)
    expect(passwordStrength('12345678Aa!')).toBe(1)
  })
})
