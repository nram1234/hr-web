import { expect, test } from '@playwright/test'

test('app boots in Arabic RTL and switches to English LTR', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('نظام الموارد البشرية')
  await page.getByRole('button', { name: 'اللغة' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('HR System')
})

test('dark theme applies the dark token set', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'داكن' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())
  expect(bg.toLowerCase()).toBe('#0b1e25')
})

test('self-hosted fonts load', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('700 16px "Readex Pro"', '2026'))).toBe(true)
  expect(await page.evaluate(() => document.fonts.check('400 16px "IBM Plex Sans Arabic"', 'دخول'))).toBe(true)
})
