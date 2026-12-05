// HR Overview against the real backend.
import { expect, test } from '@playwright/test'
import { login, password, HR } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

test('HR overview: hero, branches, trend, filter in URL, Excel export', async ({ page }) => {
  await login(page, ...HR)
  await expect(page).toHaveURL(/\/hr$/)
  await expect(page.getByRole('heading', { name: 'لوحة اليوم' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'الحضور الآن' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'الحضور حسب الفرع' })).toBeVisible()
  await expect(page.getByText(/في آخر \d+ يوم عمل/)).toBeVisible()
  const dept = page.getByLabel('كل الأقسام')
  await expect(dept.locator('option')).not.toHaveCount(1)
  await dept.selectOption({ index: 1 })
  await expect(page).toHaveURL(/department=/)
  await expect(page.getByRole('region', { name: 'الحضور الآن' })).toBeVisible()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'تصدير Excel' }).click()
  expect((await dl).suggestedFilename()).toMatch(/^overview-\d{4}-\d{2}-\d{2}\.xlsx$/)
})
