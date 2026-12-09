// U-04 · Departments against the real backend. Creates one clearly-named test row and removes only that row.
import { expect, test } from '@playwright/test'
import { apiAs, login, password, HR } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

const NAME = `قسم اختبار ${Date.now().toString(36)}`

test.afterAll(async () => {
  const hr = await apiAs(HR[1])
  await hr.from('departments').delete().eq('name_ar', NAME)
})

test('HR adds a department, picks it when hiring, then deactivates it', async ({ page }) => {
  await login(page, ...HR)
  await page.goto('/hr/settings?tab=departments')
  const table = page.getByRole('table', { name: 'الأقسام' })
  await expect(table.getByText('المبيعات')).toBeVisible()
  await page.screenshot({ path: 'test-results/departments-list.png', fullPage: true })

  await page.getByRole('button', { name: 'إضافة قسم' }).click()
  const dlg = page.getByRole('dialog', { name: 'إضافة قسم' })
  await dlg.getByLabel('اسم القسم', { exact: true }).fill(NAME)
  await dlg.getByLabel(/أقل عدد حاضر/).fill('1')
  await dlg.getByRole('button', { name: 'حفظ التغييرات' }).click()
  await expect(dlg).toBeHidden()
  await expect(table.getByText(NAME)).toBeVisible()

  await page.goto('/hr/employees')
  await page.getByRole('button', { name: /إضافة موظف/ }).click()
  const hire = page.getByRole('dialog', { name: 'موظف جديد' })
  await expect(hire.getByLabel('القسم', { exact: true }).locator('option', { hasText: NAME })).toHaveCount(1)
  await hire.getByRole('button', { name: 'إلغاء' }).first().click()

  await page.goto('/hr/settings?tab=departments')
  await page.getByRole('button', { name: `تعديل — ${NAME}` }).click()
  const edit = page.getByRole('dialog', { name: 'تعديل القسم' })
  await edit.getByRole('switch', { name: 'القسم شغّال' }).click()
  await edit.getByRole('button', { name: 'حفظ التغييرات' }).click()
  await expect(edit).toBeHidden()
  await expect(table.getByRole('row').filter({ hasText: NAME }).getByText('غير نشط')).toBeVisible()

  await page.goto('/hr/employees')
  await page.getByRole('button', { name: /إضافة موظف/ }).click()
  await expect(
    page.getByRole('dialog', { name: 'موظف جديد' }).getByLabel('القسم', { exact: true }).locator('option', { hasText: NAME }),
  ).toHaveCount(0)
})
