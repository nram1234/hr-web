import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

// Playwright's ESM loader rejects dynamic import() of CJS packages ("Unexpected module status") → require.
export const requireCjs = createRequire(import.meta.url)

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

/** Node-side Supabase client signed in as a seed user (publishable key from .env.local) — for test cleanup only. */
export async function apiAs(email: string) {
  const { createClient } = requireCjs('@supabase/supabase-js') as typeof import('@supabase/supabase-js')
  const env = Object.fromEntries(
    readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
      .trim()
      .split('\n')
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  ) as Record<string, string>
  const sb = createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  const { error } = await sb.auth.signInWithPassword({ email, password })
  if (error) throw error
  return sb
}
