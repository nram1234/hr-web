import type { TFunction } from 'i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { inviteEmployeesWith, InviteUnavailable } from '@/features/employees/form'

// Super Admin = platform scope (no tenant). Every call is a security-definer RPC that checks
// _require_super_admin() on the server; the UI never reads tenant employee data (BACKEND_API §6).

export const TENANT_STATUSES = ['trial', 'active', 'past_due', 'suspended', 'cancelled'] as const
export type TenantStatus = (typeof TENANT_STATUSES)[number]
export const COUNTRIES = ['EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO'] as const
/** Default timezone per country (the server validates it against pg_timezone_names). */
export const COUNTRY_TZ: Record<string, string> = {
  EG: 'Africa/Cairo',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  KW: 'Asia/Kuwait',
  QA: 'Asia/Qatar',
  BH: 'Asia/Bahrain',
  OM: 'Asia/Muscat',
  JO: 'Asia/Amman',
}
/** Weekend per country (Fri + Sat everywhere in this list). */
export const DEFAULT_WEEKEND = [5, 6]
export const CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,31}$/

export interface TenantRow {
  id: string
  name: string
  name_en: string | null
  code: string
  country: string
  status: TenantStatus
  plan_code: string | null
  plan_name_ar: string | null
  plan_name_en: string | null
  seats: number | null
  employees_used: number
  subscription_status: string | null
  current_period_end: string | null
  trial_ends_at: string | null
  created_at: string
}
export interface TenantKpis {
  active: number
  active_new_this_month: number
  trial: number
  trial_ending_this_week: number
  employees_total: number
  past_due: number
}
export interface Plan {
  id: string
  code: string
  name_ar: string
  name_en: string | null
  max_employees: number | null
  sort_order: number
}
export interface TenantDetail {
  tenant: {
    id: string
    name: string
    name_en: string | null
    code: string
    country: string
    status: TenantStatus
    timezone: string
    default_locale: string
    trial_ends_at: string | null
    created_at: string
  }
  plan: Plan | null
  subscription: {
    seats: number | null
    status: string
    current_period_start: string | null
    current_period_end: string | null
    provider: string | null
  } | null
  usage: { date: string; employees: number; active: number }[]
  counts: { employees: number; branches: number; sites: number; check_ins_7d: number }
  support_grants: {
    id: string
    scope: string
    reason: string | null
    starts_at: string
    expires_at: string
    revoked_at: string | null
    active: boolean
  }[]
}

const KEY = ['platform', 'sa'] as const

export function useTenants(search: string, status: TenantStatus | null) {
  return useQuery({
    queryKey: [...KEY, 'tenants', search, status],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('sa_list_tenants', {
        p_search: search.trim() || undefined,
        p_status: status ?? undefined,
      })
      if (error) throw error
      const d = data as unknown as { kpis: TenantKpis; rows: TenantRow[] | null }
      return { kpis: d.kpis, rows: d.rows ?? [] }
    },
  })
}

export function useTenantDetail(id: string) {
  return useQuery({
    queryKey: [...KEY, 'tenant', id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('sa_tenant_detail', { p_tenant: id })
      if (error) throw error
      return data as unknown as TenantDetail
    },
  })
}

export function usePlans() {
  return useQuery({
    queryKey: [...KEY, 'plans'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plans')
        .select('id, code, name_ar, name_en, max_employees, sort_order')
        .eq('active', true)
        .order('sort_order')
      if (error) throw error
      return (data ?? []) as Plan[]
    },
  })
}

function useSaMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}

export function useSetTenantStatus() {
  return useSaMutation(async (a: { tenant: string; status: TenantStatus; reason?: string }) => {
    const { error } = await supabase.rpc('sa_set_tenant_status', {
      p_tenant: a.tenant,
      p_status: a.status,
      p_reason: a.reason || undefined,
    })
    if (error) throw error
  })
}

export function useChangePlan() {
  return useSaMutation(async (a: { tenant: string; plan: string; seats: number }) => {
    const { error } = await supabase.rpc('sa_change_plan', {
      p_tenant: a.tenant,
      p_plan_code: a.plan,
      p_seats: a.seats,
    })
    if (error) throw error
  })
}

export interface NewTenant {
  name: string
  name_en: string
  code: string
  country: string
  plan: string
  seats: number | null
  trial_days: number
  admin_name: string
  admin_email: string
}

/** Payload for sa_create_tenant (pure, tested). */
export function createTenantArgs(v: NewTenant) {
  return {
    p_name: v.name.trim(),
    p_name_en: v.name_en.trim() || undefined,
    p_code: v.code.trim().toUpperCase(),
    p_country: v.country,
    p_timezone: COUNTRY_TZ[v.country] ?? 'Africa/Cairo',
    p_plan_code: v.plan,
    p_seats: v.seats ?? undefined,
    p_trial_days: v.trial_days,
    p_weekend_days: DEFAULT_WEEKEND,
    p_default_locale: 'ar',
    p_admin_name: v.admin_name.trim(),
    p_admin_email: v.admin_email.trim().toLowerCase(),
  }
}

export type CreateResult = { tenantId: string; code: string; invite: 'sent' | 'unavailable' | 'failed' }

/** Creates the company + its admin employee, then asks invite-employees to email the admin. */
export function useCreateTenant() {
  return useSaMutation(async (v: NewTenant): Promise<CreateResult> => {
    const { data, error } = await supabase.rpc('sa_create_tenant', createTenantArgs(v))
    if (error) throw error
    const d = data as unknown as { tenant_id: string; code: string; admin_employee_id: string }
    let invite: CreateResult['invite'] = 'sent'
    try {
      const r = await inviteEmployeesWith([d.admin_employee_id], { tenant_admin: true })
      if (r.invited === 0) invite = 'failed'
    } catch (e) {
      invite = e instanceof InviteUnavailable ? 'unavailable' : 'failed'
    }
    return { tenantId: d.tenant_id, code: d.code, invite }
  })
}

/** Seats bar fill (0–100) and whether it's nearly full (≥ 95 %, like the design). */
export function seatUse(used: number, seats: number | null): { pct: number; full: boolean } {
  if (!seats) return { pct: 0, full: false }
  const pct = Math.min(100, Math.round((used / seats) * 100))
  return { pct, full: pct >= 95 }
}

export const countryLabel = (t: TFunction, code: string) => {
  const key = `saCountry${code}`
  const v = t(key)
  return v === key ? code : v
}

const DAY = 86_400_000

/** Days a past-due subscription is overdue (0 if not yet). */
export function overdueDays(periodEnd: string | null, now = Date.now()): number {
  if (!periodEnd) return 0
  return Math.max(0, Math.floor((now - new Date(periodEnd).getTime()) / DAY))
}
