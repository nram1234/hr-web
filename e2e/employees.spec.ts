// Employees against the real backend. The create/edit probe deletes its row afterwards; the import is a dry run only.
import { expect, test } from '@playwright/test'
import { apiAs, login, password, requireCjs, HR } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

test('list: search in the URL, row → profile with the attendance log', async ({ page }) => {
  await login(page, ...HR)
  await page.goto('/hr/employees')
  await expect(page.getByRole('heading', { name: 'الموظفين', level: 1 })).toBeVisible()
  await expect(page.getByText(/عرض 1 – \d+ من \d+/)).toBeVisible()
  await page.getByRole('searchbox', { name: 'بحث' }).fill('أحمد سمير')
  await expect(page).toHaveURL(/q=/)
  await expect(page.getByRole('link', { name: /أحمد سمير/ })).toBeVisible()
  await page.getByRole('link', { name: /أحمد سمير/ }).click()
  await expect(page.getByRole('heading', { name: 'أحمد سمير', level: 1 })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'الحضور' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('الإحداثيات بتتمسح بعد 90 يوم · ظاهرة للمدير والـ HR بس')).toBeVisible()
  await page.getByRole('tab', { name: 'الإجازات' }).click()
  await expect(page).toHaveURL(/tab=leaves/)
})

test('create → edit → delete probe (D-12 style)', async ({ page }) => {
  const stamp = Date.now()
  const email = `e2e.probe.${stamp}@niletech.test`
  await login(page, ...HR)
  await page.goto('/hr/employees')
  await page.getByRole('button', { name: /إضافة موظف/ }).click()
  const dlg = page.getByRole('dialog', { name: 'موظف جديد' })
  await dlg.getByLabel('الاسم بالعربي').fill(`تجربة ${stamp}`)
  await dlg.getByLabel('الإيميل').fill(email)
  await dlg.getByLabel('نوع العمل').selectOption('hybrid')
  await dlg
    .getByRole('button', { name: /: مكتب$/ })
    .first()
    .click()
  // gender is required on the hire form (L-04)
  const gender = dlg.getByLabel('النوع', { exact: true })
  await expect(gender).toBeVisible()
  await expect(gender.locator('option')).toHaveText(['—', 'أنثى', 'ذكر'])
  await dlg.getByRole('button', { name: 'حفظ التغييرات' }).click()
  await expect(dlg.getByText('مطلوب')).toBeVisible()
  await gender.selectOption('female')
  await dlg.getByLabel('المدير').selectOption({ label: 'محمد علي' })
  await dlg.getByRole('button', { name: 'حفظ التغييرات' }).click()
  await expect(page).toHaveURL(/\/hr\/employees\/[0-9a-f-]{36}$/)
  const id = page.url().split('/').pop()!
  try {
    await expect(page.getByRole('heading', { name: `تجربة ${stamp}`, level: 1 })).toBeVisible()
    await expect(page.getByText('مدعو').first()).toBeVisible()
    // after a full reload (cold cache) the edit form still shows the saved selects (L-05)
    await page.reload()
    await page.getByRole('button', { name: 'تعديل البيانات' }).click()
    const edit = page.getByRole('dialog', { name: 'تعديل بيانات الموظف' })
    await expect(edit.getByLabel('الإيميل')).toHaveValue(email)
    await expect(edit.getByLabel('المدير').locator('option:checked')).toHaveText('محمد علي')
    await expect(edit.getByLabel('النوع', { exact: true })).toHaveValue('female')
    await edit.getByLabel(/المسمى الوظيفي/).fill('QA probe')
    await edit.getByRole('button', { name: 'حفظ التغييرات' }).click()
    await expect(page.getByText(/^QA probe/)).toBeVisible()
  } finally {
    const sb = await apiAs(HR[1])
    const saved = await sb.from('employees').select('gender, manager_id').eq('id', id).single()
    expect(saved.data?.gender).toBe('female')
    const del = await sb.from('employees').delete().eq('id', id).select('id')
    expect(del.error).toBeNull()
    expect(del.data).toHaveLength(1)
  }
})

test('import: template headers → live dry run shows row errors, nothing written', async ({ page }) => {
  const ExcelJS = requireCjs('exceljs') as typeof import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('S')
  ws.addRow(['الاسم بالعربي', 'الإيميل', 'نوع العمل', 'تاريخ التعيين'])
  ws.addRow(['', 'no-name@x.test', 'مكتبي', '2024-01-15'])
  ws.addRow(['تجربة استيراد', 'ahmed.samir@niletech.test', 'مكتبي', '15/01/2024'])
  const buffer = Buffer.from(await wb.xlsx.writeBuffer())
  await login(page, ...HR)
  await page.goto('/hr/employees')
  await page.getByRole('button', { name: /استيراد من Excel/ }).click()
  const dlg = page.getByRole('dialog', { name: 'استيراد الموظفين من Excel' })
  await dlg.getByLabel('اختار ملف .xlsx').setInputFiles({
    name: 'probe.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer,
  })
  await expect(dlg.getByText(/2 صف/)).toBeVisible()
  const errors = dlg.getByRole('table')
  await expect(errors).toBeVisible()
  await expect(errors.getByText('مطلوب')).toBeVisible()
  await expect(errors.getByText('مكرر')).toBeVisible()
  await expect(dlg.getByRole('button', { name: /استيراد \d+ موظف/ })).toHaveCount(0)
})
