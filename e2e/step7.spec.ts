// Step 7 pages against the real backend (read-only): HR projects / evaluations / reports / payroll,
// employee timesheet / evaluation / payslips, and salary visibility per role.
import { expect, test, type Page } from '@playwright/test'
import { login, password, EMPLOYEE, HR } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

async function opens(page: Page, path: string, heading: string) {
  await page.goto(path)
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
  await expect(page.getByText('حصلت مشكلة')).toHaveCount(0)
}

test('HR: projects, evaluations, reports, payroll load with data', async ({ page }) => {
  await login(page, ...HR)
  await opens(page, '/hr/projects', 'المشاريع والتايم شيت')
  await opens(page, '/hr/evaluations', 'التقييمات')
  await opens(page, '/hr/reports', 'التقارير')
  await expect(page.getByRole('table').first()).toBeVisible()
  await opens(page, '/hr/payroll?month=2026-11', 'المرتبات')
  await expect(page.getByRole('table', { name: /قسائم/ })).toBeVisible()
})

test('employee: timesheet, evaluation, payslips; no HR payroll', async ({ page }) => {
  await login(page, ...EMPLOYEE)
  await opens(page, '/me/timesheet', 'التايم شيت')
  await expect(page.getByRole('table', { name: 'ساعات الأسبوع' }).or(page.getByText(/مش متضاف على أي مشروع/))).toBeVisible()
  await opens(page, '/me/evaluation', 'تقييمي')
  await opens(page, '/me/payslips', 'قسائم المرتب')
  await expect(page.getByText(/قسيمة /).first()).toBeVisible()
  await page.goto('/hr/payroll')
  await expect(page).not.toHaveURL(/\/hr\/payroll/)
})
