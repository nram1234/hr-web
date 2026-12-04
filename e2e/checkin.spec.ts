// /me check-in against the real backend for reads; attendance_check is intercepted so no real events are written.
import { expect, test, type Page } from '@playwright/test'
import { login, password, EMPLOYEE } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

const HQ = { latitude: 30.0289, longitude: 31.4913, accuracy: 18 }
const receipt = (over: Record<string, unknown> = {}) => ({
  event_id: '00000000-0000-0000-0000-000000000001',
  kind: 'in',
  result: 'accepted',
  reject_reason: null,
  server_time: new Date().toISOString(),
  work_date: new Date().toISOString().slice(0, 10),
  distance_m: 44,
  accuracy_m: 18,
  site: { id: 'x', name_ar: 'المقر · القاهرة الجديدة', name_en: 'HQ', radius_m: 100 },
  day: null,
  ...over,
})

async function countGeoCalls(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __geoCalls: number }
    w.__geoCalls = 0
    const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
    navigator.geolocation.getCurrentPosition = (...a: Parameters<Geolocation['getCurrentPosition']>) => {
      w.__geoCalls++
      return orig(...a)
    }
    navigator.geolocation.watchPosition = () => {
      throw new Error('watchPosition must never be used')
    }
  })
}

test('first visit: consent before any location read; accept → check-in with web params', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(HQ)
  await countGeoCalls(page)
  let consentInsert: unknown = null
  await page.route('**/rest/v1/location_consents**', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    consentInsert = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: [] })
  })
  let sent: Record<string, unknown> | null = null
  await page.route('**/rest/v1/rpc/attendance_check', async (route) => {
    sent = route.request().postDataJSON()
    return route.fulfill({ json: receipt() })
  })
  await login(page, ...EMPLOYEE)
  await expect(page.getByRole('heading', { name: 'بنستخدم موقعك لحظة التسجيل بس' })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls)).toBe(0)
  await page.getByRole('button', { name: 'موافق، اسمح بالموقع' }).click()
  await expect.poll(() => consentInsert).toMatchObject({ platform: 'web', text_version: 'v1' })
  await page.getByRole('button', { name: 'سجّل حضورك' }).click()
  await expect(page.getByText(/اتسجّل حضورك/)).toBeVisible()
  await expect
    .poll(() => sent)
    .toMatchObject({ p_channel: 'web', p_device_hash: null, p_platform: 'web', p_kind: 'in' })
  expect(await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls)).toBe(1)
})

test('inside the zone on the real seed site; map + checklist', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(HQ)
  await login(page, ...EMPLOYEE)
  await page.getByRole('button', { name: 'حدّث الموقع' }).click()
  await expect(page.getByText('إنت جوه النطاق')).toBeVisible()
  await expect(page.getByRole('region', { name: 'خريطة النطاق' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'الأسبوع ده' })).toBeVisible()
})

test('permission denied → help', async ({ page, context }) => {
  await context.clearPermissions()
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, err) =>
      err?.({ code: 1, message: 'denied' } as GeolocationPositionError)
  })
  await login(page, ...EMPLOYEE)
  await page.getByRole('button', { name: 'سجّل حضورك' }).click()
  await expect(page.getByText('المتصفح مش مسموح له بالموقع')).toBeVisible()
  await page.getByText('إزاي أسمح بالموقع؟').click()
  await expect(page.getByText(/في Chrome/)).toBeVisible()
})

test('outside the zone → exception request → pending', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ ...HQ, latitude: 30.0345 })
  let sent: Record<string, unknown> | null = null
  await page.route('**/rest/v1/rpc/attendance_check', async (route) => {
    sent = route.request().postDataJSON()
    return route.fulfill({ json: receipt({ result: 'pending_exception', distance_m: 667 }) })
  })
  await login(page, ...EMPLOYEE)
  await page.getByRole('button', { name: 'حدّث الموقع' }).click()
  await expect(page.getByText(/إنت بره النطاق/)).toBeVisible()
  await page.getByRole('button', { name: 'سجّل حضورك' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('زيارة عميل')
  await page.getByRole('button', { name: 'ابعت الطلب' }).click()
  await expect(page.getByText('طلب الاستثناء اتبعت')).toBeVisible()
  await expect.poll(() => sent).toMatchObject({ p_exception_reason: 'زيارة عميل' })
})

test('network down → no queue, clear message', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(HQ)
  await login(page, ...EMPLOYEE)
  await expect(page.getByRole('button', { name: 'سجّل حضورك' })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'سجّل حضورك' }).click()
  await expect(page.getByText('مفيش اتصال، حاول تاني.').first()).toBeVisible()
  await context.setOffline(false)
})

test('English LTR + dark', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(HQ)
  await login(page, ...EMPLOYEE)
  await page.getByRole('button', { name: 'قائمة الحساب' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(page.getByRole('button', { name: 'Check in' })).toBeVisible()
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitemradio', { name: 'Dark' }).click()
  await page.screenshot({ path: 'test-results/checkin-en-dark.png', fullPage: true })
})
