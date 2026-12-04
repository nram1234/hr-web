import type { Page } from '@playwright/test'

export const password = process.env.E2E_PASSWORD ?? ''

export async function login(page: Page, code: string | null, identifier: string) {
  await page.goto(code === null ? '/sa/login' : '/login')
  if (code !== null) await page.getByLabel('كود الشركة').fill(code)
  await page.getByLabel(code === null ? 'الإيميل' : 'البريد أو رقم الموبايل').fill(identifier)
  await page.getByLabel('كلمة السر', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.endsWith('/login'))
}

export const HR = ['NILE-TECH', 'hala.ramadan@niletech.test'] as const
export const EMPLOYEE = ['NILE-TECH', 'ahmed.samir@niletech.test'] as const
export const SA = [null, 'sa@hrsaas.test'] as const
