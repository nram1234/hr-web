import type { Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

// Playwright's ESM loader rejects dynamic import() of CJS packages ("Unexpected module status") → require.
export const requireCjs = createRequire(import.meta.url)

export const password = process.env.E2E_PASSWORD ?? ''

// Supabase Auth rate-limits password sign-ins per IP: sign each seed user in through the UI once, then reuse
// their session (only the `sb-*` localStorage entries — never theme/language) for 20 minutes.
const AUTH_DIR = new URL('../test-results/.auth/', import.meta.url)
const AUTH_TTL = 20 * 60_000

export async function login(page: Page, code: string | null, identifier: string) {
  const file = new URL(`${encodeURIComponent(identifier)}.json`, AUTH_DIR)
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < AUTH_TTL) {
    const entries = JSON.parse(readFileSync(file, 'utf8')) as [string, string][]
    await page.addInitScript((e: [string, string][]) => {
      if (sessionStorage.getItem('__e2e_seeded')) return
      for (const [k, v] of e) localStorage.setItem(k, v)
      sessionStorage.setItem('__e2e_seeded', '1')
    }, entries)
    await page.goto(code === null ? '/sa' : '/')
    await page.waitForURL((u) => /^\/(me|hr|sa)(\/|$)/.test(u.pathname))
    return
  }
  await page.goto(code === null ? '/sa/login' : '/login')
  if (code !== null) await page.getByLabel('كود الشركة').fill(code)
  await page.getByLabel(code === null ? 'الإيميل' : 'البريد أو رقم الموبايل').fill(identifier)
  await page.getByLabel('كلمة السر', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'دخول', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.endsWith('/login'))
  const entries = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('sb-')))
  if (entries.length) {
    mkdirSync(AUTH_DIR, { recursive: true })
    const tmp = new URL(`${encodeURIComponent(identifier)}.${process.pid}.tmp`, AUTH_DIR)
    writeFileSync(tmp, JSON.stringify(entries))
    renameSync(tmp, file)
  }
}

export const HR = ['NILE-TECH', 'hala.ramadan@niletech.test'] as const
export const EMPLOYEE = ['NILE-TECH', 'ahmed.samir@niletech.test'] as const
export const SA = [null, 'sa@hrsaas.test'] as const

/** Node-side Supabase client signed in as a seed user (publishable key from .env.local) — for test cleanup only. */
const clients = new Map<string, Promise<import('@supabase/supabase-js').SupabaseClient>>()
export function apiAs(email: string) {
  if (!clients.has(email)) clients.set(email, signIn(email))
  return clients.get(email)!
}
async function signIn(email: string) {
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
