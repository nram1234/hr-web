import { expect, test } from '@playwright/test'
import { apiAs, HR, login, password } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

test('settings: sites editor live update probe (radius changed, then reverted)', async ({ page }) => {
  const sb = await apiAs(HR[1])
  const { data: site } = await sb
    .from('site_list')
    .select('id, name_ar, radius_m')
    .eq('kind', 'branch')
    .order('name_ar')
    .limit(1)
    .single()
  const original = site!.radius_m!
  const next = original === 150 ? 160 : 150
  try {
    await login(page, ...HR)
    await page.goto(`/hr/settings?site=${site!.id}`)
    await expect(page.getByRole('heading', { level: 1, name: 'الإعدادات' })).toBeVisible()
    await expect(page.getByRole('region', { name: /الدائرة حوالين/ })).toBeVisible()
    await page.getByRole('slider', { name: /نصف قطر الدائرة/ }).fill(String(next))
    await expect(page.getByRole('slider', { name: new RegExp(`· ${next} متر`) })).toBeVisible()
    await page.getByRole('button', { name: 'حفظ التغييرات' }).click()
    await expect(page.getByRole('button', { name: 'حفظ التغييرات' })).toBeDisabled()
    await expect
      .poll(async () => (await sb.from('site_list').select('radius_m').eq('id', site!.id).single()).data?.radius_m)
      .toBe(next)
    await expect(page.getByText(`فرع · ${next} م`)).toBeVisible()
    await page.getByRole('tab', { name: 'الورديات' }).click()
    await expect(page).toHaveURL(/tab=shifts/)
  } finally {
    await sb.from('sites').update({ radius_m: original }).eq('id', site!.id)
    const { data } = await sb.from('site_list').select('radius_m').eq('id', site!.id).single()
    expect(data?.radius_m).toBe(original)
  }
})

test('settings: shifts + leave policies on the real backend (read only, dialog cancelled)', async ({ page }) => {
  await login(page, ...HR)
  await page.goto('/hr/settings?tab=shifts')
  const shifts = page.getByRole('table', { name: 'الورديات' })
  await expect(shifts.getByRole('row').nth(1)).toBeVisible()
  await page.getByRole('button', { name: /^تعديل — / }).first().click()
  await expect(page.getByRole('dialog').getByLabel('اسم الوردية', { exact: true })).not.toHaveValue('')
  await page.getByRole('dialog').getByRole('button', { name: 'إلغاء' }).click()
  await page.getByRole('tab', { name: 'سياسات الإجازات' }).click()
  await expect(page).toHaveURL(/tab=leave_policies/)
  const types = page.getByRole('table', { name: 'سياسات الإجازات' })
  await expect(types.getByText('annual')).toBeVisible()
  await expect(page.getByText(/راجعها مع HR\/القانوني/)).toBeVisible()
})
