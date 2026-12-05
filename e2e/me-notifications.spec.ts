// /me/notifications against the real backend (read only — the seed's unread row stays unread).
import { expect, test } from '@playwright/test'
import { login, password, EMPLOYEE } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

test('employee notifications: list + unread badge in the top bar', async ({ page }) => {
  await login(page, ...EMPLOYEE)
  await page.goto('/me/notifications')
  await expect(page.getByRole('heading', { name: 'الإشعارات', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: /نسيت تسجّل انصراف/ }).first()).toBeVisible()
  await expect(page.getByLabel(/مش مقروء/).first()).toBeVisible()
  await expect(page.getByRole('navigation').getByText(/^\d+$/).first()).toBeVisible()
})
