// L-03/L-04 · Leave types by gender against the real backend. Read-only: nothing is written.
import { expect, test } from '@playwright/test'
import { apiAs, login, password, EMPLOYEE, HR } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

const shot = (name: string) => `test-results/gender-${name}.png`

test('HR: hire form asks for gender; maternity is women-only in leave policies', async ({ page }) => {
  await login(page, ...HR)
  await page.goto('/hr/employees')
  await page.getByRole('button', { name: /إضافة موظف/ }).click()
  const dlg = page.getByRole('dialog', { name: 'موظف جديد' })
  const gender = dlg.getByLabel('النوع', { exact: true })
  await gender.scrollIntoViewIfNeeded()
  await expect(gender.locator('option')).toHaveText(['—', 'أنثى', 'ذكر'])
  await page.screenshot({ path: shot('hire-form') })
  await dlg.getByRole('button', { name: 'إلغاء' }).first().click()

  await page.goto('/hr/settings?tab=leave_policies')
  const row = page.getByRole('table', { name: 'سياسات الإجازات' }).getByRole('row').filter({ hasText: 'أمومة' })
  await expect(row.getByText('للسيدات فقط')).toBeVisible()
  await row.getByRole('button', { name: /تعديل/ }).click()
  const edit = page.getByRole('dialog')
  await expect(edit.getByLabel('متاحة لـ')).toHaveValue('female')
  await page.screenshot({ path: shot('policy') })
})

test('employee: request form and server follow the employee gender', async ({ page }) => {
  const hr = await apiAs(HR[1])
  const me = await hr.from('employees').select('gender').eq('email', EMPLOYEE[1]).single()
  expect(me.error).toBeNull()
  const isFemale = me.data!.gender === 'female'

  await login(page, ...EMPLOYEE)
  await page.goto('/me/leaves')
  await page.getByRole('button', { name: /طلب جديد/ }).click()
  const select = page.getByRole('dialog').getByLabel('نوع الإجازة')
  const options = (await select.locator('option').allTextContents()).map((o) => o.split(' · ')[0])
  expect(options).toContain('سنوية')
  expect(options.includes('أمومة')).toBe(isFemale)
  await page.screenshot({ path: shot('request-form') })

  // the server refuses it too, even when the form is bypassed
  const sb = await apiAs(EMPLOYEE[1])
  const mat = await sb.from('leave_types').select('id').eq('code', 'maternity').single()
  expect(mat.error).toBeNull()
  const pv = await sb.rpc('leave_request_preview', { p_type: mat.data!.id, p_start: '2027-03-07', p_end: '2027-03-08' })
  expect(pv.error).toBeNull()
  const errors = (pv.data as { errors: string[] }).errors
  expect(errors.includes('gender_not_allowed')).toBe(!isFemale)
  if (!isFemale) {
    const sub = await sb.rpc('submit_leave_request', { p_type: mat.data!.id, p_start: '2027-03-07', p_end: '2027-03-08' })
    expect(sub.error?.message).toBe('gender_not_allowed')
  }
})
