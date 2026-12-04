// /me/attendance against the real backend (reads only).
import { expect, test } from '@playwright/test'
import { login, password, EMPLOYEE } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

test('employee attendance log: calendar, summary, month switch (ar)', async ({ page }) => {
  await login(page, ...EMPLOYEE)
  await page.goto('/me/attendance')
  await expect(page.getByRole('heading', { name: 'سجل الحضور' })).toBeVisible()
  await expect(page.getByRole('grid')).toBeVisible()
  await expect(page.getByRole('button', { name: 'الشهر الجاي' })).toBeDisabled()
  await page.getByRole('button', { name: 'الشهر اللي فات' }).click()
  await expect(page.getByRole('button', { name: 'الشهر الجاي' })).toBeEnabled()
  await expect(page.getByRole('grid')).toBeVisible()
})
