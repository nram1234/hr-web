import { expect, test } from '@playwright/test'
import { apiAs, HR, login, password } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

const PROBE = 'e2e عطلة تجربة'

test.afterAll(async () => {
  if (!password) return
  const sb = await apiAs(HR[1])
  await sb.from('holidays').delete().eq('name_ar', PROBE)
})

test('HR leaves: queue, heatmap, balances, holidays add → delete (real backend)', async ({ page }) => {
  await login(page, ...HR)
  await page.goto('/hr/leaves')
  await expect(page.getByRole('heading', { level: 1, name: 'الإجازات' })).toBeVisible()
  await expect(page.getByText(/طلب مستني · .* في إجازة النهارده/)).toBeVisible()
  await expect(page.getByRole('table', { name: 'الطلبات' }).or(page.getByText('مفيش طلبات مستنية'))).toBeVisible()
  await expect(page.getByRole('grid').first()).toBeVisible()

  await page.getByRole('tab', { name: 'الأرصدة' }).click()
  await expect(page).toHaveURL(/tab=balances/)
  await expect(page.getByRole('table', { name: 'الأرصدة' }).getByRole('row').nth(1)).toBeVisible()

  await page.getByRole('tab', { name: 'العطلات' }).click()
  await expect(page).toHaveURL(/tab=holidays/)
  await page.getByLabel('التاريخ').fill('2099-12-24')
  await page.getByLabel('اسم العطلة (عربي)').fill(PROBE)
  await page.getByRole('button', { name: 'إضافة عطلة' }).click()
  await expect(page.getByText(PROBE)).toBeVisible()
  await page.getByRole('button', { name: `حذف — ${PROBE}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'حذف' }).click()
  await expect(page.getByText(PROBE)).toHaveCount(0)
  const sb = await apiAs(HR[1])
  const { data } = await sb.from('holidays').select('id').eq('name_ar', PROBE)
  expect(data).toEqual([])

  await page.getByRole('tab', { name: 'السياسات' }).click()
  await expect(page).toHaveURL(/\/hr\/settings\?tab=leave_policies/)
})
