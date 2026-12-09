// U-03 · Super Admin companies against the real backend. Read-only: dialogs are opened and cancelled.
import { expect, test } from '@playwright/test'
import { login, password, SA } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

for (const width of [1280, 390]) {
  test(`companies list and detail at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await login(page, ...SA)
    await page.goto('/sa')
    await expect(page.getByRole('heading', { name: 'الشركات', level: 1 })).toBeVisible()
    const table = page.getByRole('table', { name: 'الشركات' })
    await expect(table.getByText('NILE-TECH')).toBeVisible()
    await expect(page.getByText('شركات نشطة')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/sa-list-${width}.png`, fullPage: true })

    await page.getByRole('radio', { name: 'تجربة' }).click()
    await expect(table.getByText('NILE-TECH')).toBeHidden()
    await page.getByRole('radio', { name: 'الكل' }).click()
    await page.getByRole('searchbox').fill('nile')
    await expect(table.getByRole('row')).toHaveCount(2)

    await page.getByRole('button', { name: 'إضافة شركة' }).click()
    const create = page.getByRole('dialog', { name: 'شركة جديدة' })
    await expect(create.getByLabel('الباقة')).toContainText('Business')
    await page.screenshot({ path: `test-results/sa-create-${width}.png` })
    await create.getByRole('button', { name: 'إلغاء' }).click()

    await table.getByRole('button', { name: 'إدارة' }).first().click()
    await page.waitForURL('**/sa/tenants/*')
    await expect(page.getByRole('heading', { level: 1, name: /نايل تك/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'الاشتراك' })).toBeVisible()
    await expect(page.getByText(/بيانات الموظفين مش ظاهرة|صلاحيات الدعم/).first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `test-results/sa-detail-${width}.png`, fullPage: true })
    await page.getByRole('button', { name: 'تغيير الباقة' }).click()
    await expect(page.getByRole('dialog', { name: 'تغيير الباقة' }).getByLabel('المقاعد')).not.toHaveValue('')
    await page.getByRole('dialog').getByRole('button', { name: 'إلغاء' }).click()
  })
}
