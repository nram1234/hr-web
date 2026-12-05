// /me/leaves against the real backend: submits a real unpaid one-day request on a far weekday, then cancels it.
import { expect, test } from '@playwright/test'
import { apiAs, login, password, EMPLOYEE } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

const REASON = 'e2e — هيتلغي فورًا'

// An interrupted earlier run may have left its request pending → cancel it (as the employee, through the RPC).
test.beforeAll(async () => {
  if (!password) return
  const sb = await apiAs(EMPLOYEE[1])
  const { data } = await sb
    .from('leave_requests')
    .select('id')
    .eq('reason', REASON)
    .in('status', ['pending_manager', 'pending_hr'])
  for (const r of data ?? []) await sb.rpc('cancel_leave_request', { p_request: r.id })
})

/** A working day 20–60 days ahead: not the weekend, not a company holiday (random → no clash with old rows). */
async function farWeekday() {
  const sb = await apiAs(EMPLOYEE[1])
  const { data } = await sb.from('holidays').select('date')
  const holidays = new Set((data ?? []).map((h) => h.date))
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + 20 + Math.floor(Math.random() * 40))
  const iso = () => d.toISOString().slice(0, 10)
  while (d.getUTCDay() === 5 || d.getUTCDay() === 6 || holidays.has(iso())) d.setUTCDate(d.getUTCDate() + 1)
  return iso()
}

test('employee leaves: balances, preview, submit, cancel', async ({ page }) => {
  await login(page, ...EMPLOYEE)
  await page.goto('/me/leaves')
  await expect(page.getByRole('heading', { name: 'الإجازات', level: 1 })).toBeVisible()
  await expect(page.getByText(/متبقي لك/)).toBeVisible()
  const before = await page.getByRole('button', { name: 'إلغاء الطلب' }).count()

  await page.getByRole('button', { name: /طلب جديد/ }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('نوع الإجازة').selectOption({ label: 'بدون مرتب' })
  const day = await farWeekday()
  await dlg.getByLabel('من', { exact: true }).fill(day)
  await dlg.getByLabel('إلى', { exact: true }).fill(day)
  await expect(dlg.getByText(/يوم عمل/)).toBeVisible()
  await expect(dlg.getByText(/مسار الموافقة/)).toBeVisible()
  await dlg.getByLabel(/ملاحظة لمديرك/).fill(REASON)
  await dlg.getByRole('button', { name: 'ابعت الطلب' }).click()
  await expect(dlg).toBeHidden()
  await expect(page.getByRole('button', { name: 'إلغاء الطلب' })).toHaveCount(before + 1)

  // Cancel exactly the request this test created, then check the server agrees.
  const sb = await apiAs(EMPLOYEE[1])
  const created = await sb
    .from('leave_requests')
    .select('id, status')
    .eq('reason', REASON)
    .eq('start_date', day)
    .in('status', ['pending_manager', 'pending_hr'])
    .single()
  expect(created.data?.status).toMatch(/^pending/)
  const row = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'إلغاء الطلب' }) })
    .filter({ hasText: 'بدون مرتب' })
  await row.getByRole('button', { name: 'إلغاء الطلب' }).click()
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'إلغاء الطلب' }).click()
  await expect(page.getByRole('button', { name: 'إلغاء الطلب' })).toHaveCount(before)
  await expect
    .poll(
      async () => (await sb.from('leave_requests').select('status').eq('id', created.data!.id).single()).data?.status,
    )
    .toBe('cancelled')
})
