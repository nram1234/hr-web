// U-01 · Self-service password change against the real auth server (no email involved).
// Uses one seed employee (islam.fathy) and always puts the seed password back, even if a step fails.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { password, requireCjs } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')
test.describe.configure({ mode: 'serial' })

const EMAIL = 'islam.fathy@niletech.test'
const OTHER_EMAIL = 'ahmed.samir@niletech.test'
const TEMP = `E2e-${Date.now().toString(36)}-Pw!`
const shot = (name: string) => `test-results/account-${name}.png`

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
) as Record<string, string>

function client() {
  const { createClient } = requireCjs('@supabase/supabase-js') as typeof import('@supabase/supabase-js')
  return createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
}
async function canSignIn(email: string, pw: string) {
  const { error } = await client().auth.signInWithPassword({ email, password: pw })
  return !error
}

// Safety net: whatever happened, the account ends with the seed password.
test.afterAll(async () => {
  const sb = client()
  const { error } = await sb.auth.signInWithPassword({ email: EMAIL, password: TEMP })
  if (!error) await sb.auth.updateUser({ password, current_password: TEMP })
})

test('server refuses a password change without the right current password', async () => {
  const sb = client()
  const { data, error } = await sb.auth.signInWithPassword({ email: EMAIL, password })
  expect(error).toBeNull()
  const missing = await sb.auth.updateUser({ password: TEMP })
  expect(missing.error?.code).toBe('current_password_required')
  const wrong = await sb.auth.updateUser({ password: TEMP, current_password: 'not-the-password' })
  expect(['current_password_invalid', 'current_password_mismatch']).toContain(wrong.error?.code)
  const same = await sb.auth.updateUser({ password, current_password: password })
  expect(same.error?.code).toBe('same_password')
  expect(await canSignIn(EMAIL, password)).toBe(true)

  // A normal user's token can't reach the admin API that sets other people's passwords.
  const { data: other } = await sb.from('employees').select('user_id').eq('email', OTHER_EMAIL).maybeSingle()
  const target = (other as { user_id: string } | null)?.user_id ?? '00000000-0000-0000-0000-000000000000'
  const res = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/admin/users/${target}`, {
    method: 'PUT',
    headers: {
      apikey: env.VITE_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${data.session!.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password: TEMP }),
  })
  expect([401, 403]).toContain(res.status)
  expect(await canSignIn(OTHER_EMAIL, TEMP)).toBe(false)
})

test('employee changes their own password from My account, then signs in with it', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('كود الشركة').fill('NILE-TECH')
  await page.getByLabel('البريد أو رقم الموبايل').fill(EMAIL)
  await page.getByLabel('كلمة السر', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await page.waitForURL((u) => u.pathname.startsWith('/me'))

  await page.getByRole('button', { name: 'قائمة الحساب' }).click()
  await page.getByRole('menuitem', { name: 'حسابي' }).click()
  await page.waitForURL('**/me/account')
  await expect(page.getByRole('heading', { name: 'حسابي', level: 1 })).toBeVisible()
  await expect(page.getByText(EMAIL)).toBeVisible()

  const form = page.getByRole('form', { name: 'تغيير كلمة السر' })
  // Wrong current password → refused by the server, shown on the field.
  await form.getByLabel('كلمة السر الحالية').fill('not-the-password')
  await form.getByLabel('كلمة السر الجديدة').fill(TEMP)
  await form.getByLabel('أكّد كلمة السر').fill(TEMP)
  await form.getByRole('button', { name: 'تغيير كلمة السر' }).click()
  await expect(form.getByText('كلمة السر الحالية غلط.')).toBeVisible()

  // Mismatch → refused before the server.
  await form.getByLabel('كلمة السر الحالية').fill(password)
  await form.getByLabel('أكّد كلمة السر').fill(`${TEMP}x`)
  await form.getByRole('button', { name: 'تغيير كلمة السر' }).click()
  await expect(form.getByText('كلمتين السر مش زي بعض.')).toBeVisible()

  await form.getByLabel('أكّد كلمة السر').fill(TEMP)
  await expect(form.getByText(/القوة/)).toBeVisible()
  await form.getByRole('button', { name: 'تغيير كلمة السر' }).click()
  await expect(form.getByText(/استخدم الجديدة/)).toBeVisible()
  await page.screenshot({ path: shot('changed'), fullPage: true })

  // Still signed in here; the new password works and the old one doesn't.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'حسابي', level: 1 })).toBeVisible()
  expect(await canSignIn(EMAIL, TEMP)).toBe(true)
  expect(await canSignIn(EMAIL, password)).toBe(false)

  // Put the seed password back through the same page.
  await form.getByLabel('كلمة السر الحالية').fill(TEMP)
  await form.getByLabel('كلمة السر الجديدة').fill(password)
  await form.getByLabel('أكّد كلمة السر').fill(password)
  await form.getByRole('button', { name: 'تغيير كلمة السر' }).click()
  await expect(form.getByText(/استخدم الجديدة/)).toBeVisible()
  expect(await canSignIn(EMAIL, password)).toBe(true)
})

test('HR and super admin reach My account from their menus', async ({ page }) => {
  for (const [code, email, area] of [
    ['NILE-TECH', 'hala.ramadan@niletech.test', 'hr'],
    [null, 'sa@hrsaas.test', 'sa'],
  ] as const) {
    await page.context().clearCookies()
    await page.goto('/')
    await page.evaluate(() => localStorage.clear())
    await page.goto(code === null ? '/sa/login' : '/login')
    if (code) await page.getByLabel('كود الشركة').fill(code)
    await page.getByLabel(code === null ? 'الإيميل' : 'البريد أو رقم الموبايل').fill(email)
    await page.getByLabel('كلمة السر', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'دخول', exact: true }).click()
    await page.waitForURL((u) => u.pathname.startsWith(`/${area}`) && !u.pathname.endsWith('/login'))
    await page.goto(`/${area}/account`)
    await expect(page.getByRole('heading', { name: 'حسابي', level: 1 })).toBeVisible()
    await expect(page.getByRole('form', { name: 'تغيير كلمة السر' })).toBeVisible()
    await page.screenshot({ path: shot(area), fullPage: true })
  }
})
