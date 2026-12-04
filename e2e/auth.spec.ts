// Live sign-in against the dev Supabase project (seed accounts). Needs E2E_PASSWORD (= SEED_PASSWORD); skipped without it.
import { expect, test, type Page } from '@playwright/test'

const password = process.env.E2E_PASSWORD ?? ''
test.skip(!password, 'E2E_PASSWORD not set')

export async function login(page: Page, code: string | null, identifier: string) {
  await page.goto(code === null ? '/sa/login' : '/login')
  if (code !== null) await page.getByLabel('كود الشركة').fill(code)
  await page.getByLabel(code === null ? 'الإيميل' : 'البريد أو رقم الموبايل').fill(identifier)
  await page.getByLabel('كلمة السر', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
}

test('HR lands on /hr and can open /me', async ({ page }) => {
  await login(page, 'NILE-TECH', 'hala.ramadan@niletech.test')
  await expect(page).toHaveURL(/\/hr$/)
  await page.getByRole('button', { name: 'قائمة الحساب' }).first().click()
  await page.getByRole('menuitem', { name: 'حضوري' }).click()
  await expect(page).toHaveURL(/\/me$/)
})

test('employee lands on /me and is kept out of /hr and /sa', async ({ page }) => {
  await login(page, 'nile-tech', 'ahmed.samir@niletech.test')
  await expect(page).toHaveURL(/\/me$/)
  await page.goto('/hr/employees')
  await expect(page).toHaveURL(/\/me$/)
  await page.goto('/sa')
  await expect(page).toHaveURL(/\/me$/)
})

test('executive lands on /hr', async ({ page }) => {
  await login(page, 'NILE-TECH', 'amr.elsherif@niletech.test')
  await expect(page).toHaveURL(/\/hr$/)
})

test('Super Admin lands on /sa', async ({ page }) => {
  await login(page, null, 'sa@hrsaas.test')
  await expect(page).toHaveURL(/\/sa$/)
})

test('wrong company → message, stays signed out', async ({ page }) => {
  await login(page, 'RIYADA', 'hala.ramadan@niletech.test')
  await expect(page.getByRole('alert')).toHaveText('الحساب ده مش تبع الشركة دي.')
  await page.goto('/hr')
  await expect(page).toHaveURL(/\/login/)
})

test('unknown company code and wrong password messages', async ({ page }) => {
  await login(page, 'NOPE-CO', 'hala.ramadan@niletech.test')
  await expect(page.getByRole('alert')).toHaveText('كود الشركة ده مش موجود أو الشركة موقوفة.')
  await page.getByLabel('كلمة السر', { exact: true }).fill('wrong-password-1')
  await page.getByLabel('كود الشركة').fill('NILE-TECH')
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('الإيميل أو كلمة السر غلط.')
})

test('employee portal user on Super Admin login is refused', async ({ page }) => {
  await login(page, null, 'ahmed.samir@niletech.test')
  await expect(page.getByRole('alert')).toHaveText('الحساب ده مش حساب مالك المنتج.')
})

test('sign out returns to login and clears the session', async ({ page }) => {
  await login(page, 'NILE-TECH', 'ahmed.samir@niletech.test')
  await expect(page).toHaveURL(/\/me$/)
  await page.getByRole('button', { name: 'قائمة الحساب' }).first().click()
  await page.getByRole('menuitem', { name: 'تسجيل الخروج' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto('/me')
  await expect(page).toHaveURL(/\/login\?from=%2Fme$/)
})

test('"from" is honoured after sign-in when allowed', async ({ page }) => {
  await page.goto('/hr/leaves')
  await expect(page).toHaveURL(/from=%2Fhr%2Fleaves/)
  await page.getByLabel('كود الشركة').fill('NILE-TECH')
  await page.getByLabel('البريد أو رقم الموبايل').fill('hala.ramadan@niletech.test')
  await page.getByLabel('كلمة السر', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await expect(page).toHaveURL(/\/hr\/leaves$/)
})
