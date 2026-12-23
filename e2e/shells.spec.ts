import { expect, test } from '@playwright/test'
import { login, password, HR, EMPLOYEE, SA } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

const widths = [1400, 1000, 600] as const

for (const w of widths) {
  test(`HR shell at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 })
    await login(page, ...HR)
    await expect(page).toHaveURL(/\/hr$/)
    if (w >= 1200) await expect(page.getByRole('complementary').getByText('هالة رمضان')).toBeVisible()
    const menuButton = page.getByRole('button', { name: 'القائمة الرئيسية' })
    if (w >= 1200) {
      await expect(page.getByRole('link', { name: /الموظفين/ }).first()).toBeVisible()
      await expect(menuButton).toBeHidden()
    } else if (w >= 800) {
      await expect(page.getByRole('link', { name: 'الموظفين' }).first()).toBeVisible() // rail: label via aria-label
      await expect(menuButton).toBeHidden()
    } else {
      await expect(menuButton).toBeVisible()
      await menuButton.click()
      await page
        .getByRole('dialog')
        .getByRole('link', { name: /الموظفين/ })
        .click()
      await expect(page).toHaveURL(/\/hr\/employees$/)
    }
    await page.screenshot({ path: `test-results/shells/hr-${w}.png`, fullPage: true })
  })

  test(`employee shell at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 })
    await login(page, ...EMPLOYEE)
    await expect(page).toHaveURL(/\/me$/)
    await expect(page.getByRole('banner')).toContainText('نايل تك')
    await page.getByRole('link', { name: /سجلّي/ }).filter({ visible: true }).first().click()
    await expect(page).toHaveURL(/\/me\/attendance$/)
    await page.screenshot({ path: `test-results/shells/me-${w}.png`, fullPage: true })
  })
}

test('Super Admin shell + dark theme', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await login(page, ...SA)
  await expect(page.getByRole('link', { name: /الشركات/ }).first()).toBeVisible()
  await page.getByRole('button', { name: 'قائمة الحساب' }).first().click()
  await page.getByRole('menuitemradio', { name: 'داكن' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.screenshot({ path: 'test-results/shells/sa-1400-dark.png', fullPage: true })
})
