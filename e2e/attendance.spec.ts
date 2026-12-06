import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { hrappDir } from '../scripts/hrapp.mjs'
import { apiAs, EMPLOYEE, HR, login, password } from './helpers'

test.skip(!password, 'E2E_PASSWORD not set')

test('HR live attendance: feed, map, tabs in the URL (real backend, read only)', async ({ page }) => {
  await login(page, ...HR)
  await page.goto('/hr/attendance')
  await expect(page.getByRole('heading', { level: 1, name: 'الحضور' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'آخر التسجيلات' })).toBeVisible()
  await expect(page.getByRole('region', { name: /خريطة الموقع/ })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'الموقع' })).toBeVisible()
  await page.getByRole('tab', { name: /السجل الشهري/ }).click()
  await expect(page).toHaveURL(/tab=monthly/)
  await expect(page.getByRole('table', { name: 'السجل الشهري' })).toBeVisible()
  await page.getByRole('button', { name: 'الشهر اللي فات' }).click()
  await expect(page.getByRole('table', { name: 'السجل الشهري' }).getByRole('row').nth(1)).toBeVisible()
  await page.getByRole('tab', { name: /التصحيحات/ }).click()
  await expect(page).toHaveURL(/tab=regularizations/)
  await page.getByRole('tab', { name: /الاستثناءات/ }).click()
  await expect(page).toHaveURL(/tab=exceptions/)
})

/**
 * Live probe (opt-in, writes then deletes): the seed employee checks in from the web on the seed site;
 * the HR page — already open, no reload — shows it on top of the feed with the "ويب" badge (Realtime).
 * Cleanup removes the event and the day row it created through the DB script (service connection).
 */
test('Realtime: a web check-in appears in the open feed with the "ويب" badge', async ({ page }) => {
  test.skip(process.env.E2E_LIVE_WRITE !== '1', 'set E2E_LIVE_WRITE=1 to run the write probe')
  const hrapp = hrappDir()
  test.skip(!hrapp, 'needs hrapp next to this repo (or HRAPP_DIR) for the cleanup DB script')
  const db = (q: string) =>
    execFileSync('node', [path.join(hrapp!, 'supabase/scripts/db.mjs'), 'sql', q], { encoding: 'utf8' })
  await login(page, ...HR)
  await page.goto('/hr/attendance')
  const feed = page.getByRole('region', { name: 'آخر التسجيلات' })
  await expect(feed).toBeVisible()
  await page.waitForTimeout(1500) // let the Realtime channel join

  const sb = await apiAs(EMPLOYEE[1])
  const { data: me } = await sb.from('employees').select('id').eq('email', EMPLOYEE[1]).single()
  const { data: site } = await sb.from('site_list').select('id, lat, lng').eq('kind', 'branch').limit(1).single()
  const hadDay = db(
    `select count(*) from attendance_days where employee_id='${me!.id}' and work_date = (now() at time zone 'Africa/Cairo')::date`,
  )
  const res = await sb.rpc('attendance_check', {
    p_kind: 'in',
    p_lat: site!.lat,
    p_lng: site!.lng,
    p_accuracy: 20,
    p_is_mock: false,
    p_device_hash: null,
    p_idempotency_key: randomUUID(),
    p_site_id: site!.id,
    p_channel: 'web',
    p_platform: 'web',
    p_device_model: 'e2e probe',
  })
  try {
    expect(res.error).toBeNull()
    const first = feed.getByRole('listitem').first()
    await expect(first.getByText('ويب')).toBeVisible({ timeout: 15_000 })
    await expect(first).toContainText('أحمد سمير')
  } finally {
    db(
      `delete from attendance_events where employee_id='${me!.id}' and channel='web' and device_id is null and server_time > now() - interval '10 minutes'`,
    )
    if (/'0'/.test(hadDay))
      db(
        `delete from attendance_days where employee_id='${me!.id}' and work_date = (now() at time zone 'Africa/Cairo')::date`,
      )
  }
})
