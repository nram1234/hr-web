// /me/leaves against the real backend: submits a real unpaid one-day request on a far weekday, then cancels it.
import { expect, test } from '@playwright/test'
import { login, password, EMPLOYEE } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

function farWeekday() {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + 20 + Math.floor(Math.random() * 40))
  while (d.getUTCDay() === 5 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

test('employee leaves: balances, preview, submit, cancel', async ({ page }) => {
  await login(page, ...EMPLOYEE)
  await page.goto('/me/leaves')
  await expect(page.getByRole('heading', { name: 'الإجازات' })).toBeVisible()
  await expect(page.getByText(/متبقي لك/)).toBeVisible()
  const before = await page.getByRole('button', { name: 'إلغاء الطلب' }).count()

  await page.getByRole('button', { name: /طلب جديد/ }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('نوع الإجازة').selectOption({ label: 'بدون مرتب' })
  const day = farWeekday()
  await dlg.getByLabel('من', { exact: true }).fill(day)
  await dlg.getByLabel('إلى', { exact: true }).fill(day)
  await expect(dlg.getByText(/يوم عمل/)).toBeVisible()
  await expect(dlg.getByText(/مسار الموافقة/)).toBeVisible()
  await dlg.getByLabel(/ملاحظة لمديرك/).fill('e2e — هيتلغي فورًا')
  await dlg.getByRole('button', { name: 'ابعت الطلب' }).click()
  await expect(dlg).toBeHidden()
  await expect(page.getByRole('button', { name: 'إلغاء الطلب' })).toHaveCount(before + 1)

  await page.getByRole('button', { name: 'إلغاء الطلب' }).first().click()
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'إلغاء الطلب' }).click()
  await expect(page.getByRole('button', { name: 'إلغاء الطلب' })).toHaveCount(before)
  await expect(page.getByText('اتلغت').first()).toBeVisible()
})
