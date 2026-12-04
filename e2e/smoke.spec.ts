import { expect, test } from '@playwright/test'

test('signed out → login page in Arabic RTL; English LTR survives reload', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('أهلًا بيك')
  await page.getByRole('button', { name: 'اللغة' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome')
})

test('dark theme applies the dark token set', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('radio', { name: 'داكن' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())
  expect(bg.toLowerCase()).toBe('#0b1e25')
})

test('self-hosted fonts load', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible() // lazy page rendered → its fonts requested
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('600 16px "Readex Pro"', 'أهلًا بيك'))).toBe(true)
  expect(await page.evaluate(() => document.fonts.check('400 16px "IBM Plex Sans Arabic"', 'دخول'))).toBe(true)
})

test('protected page while signed out → login with from', async ({ page }) => {
  await page.goto('/hr/employees')
  await expect(page).toHaveURL(/\/login\?from=%2Fhr%2Femployees$/)
  await page.goto('/sa/tenants')
  await expect(page).toHaveURL(/\/sa\/login\?from=%2Fsa%2Ftenants$/)
})

test('form validation shows required messages', async ({ page }) => {
  await page.goto('/login')
  await page.evaluate(() => localStorage.removeItem('hr.companyCode'))
  await page.reload()
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await expect(page.getByText('مطلوب').first()).toBeVisible()
})
