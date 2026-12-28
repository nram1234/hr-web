import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import type { Json } from '@/lib/database.types'

// ── Shifts ───────────────────────────────────────────────────────────────────

export interface ShiftDraft {
  id: string | null
  name_ar: string
  name_en: string | null
  flexible: boolean
  start_time: string | null // HH:MM[:SS]
  end_time: string | null
  required_minutes: number | null
  grace_minutes: number | null
  break_minutes: number
  work_days: number[] // 0 = Sunday … 6 = Saturday
  active: boolean
}

export const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')
const minutes = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h! * 60 + m!
}
/** A fixed shift whose end is at or before its start runs past midnight. */
export const isNight = (s: Pick<ShiftDraft, 'flexible' | 'start_time' | 'end_time'>) =>
  !s.flexible && !!s.start_time && !!s.end_time && minutes(hhmm(s.end_time)) <= minutes(hhmm(s.start_time))

export const newShift = (weekend: number[]): ShiftDraft => ({
  id: null,
  name_ar: '',
  name_en: null,
  flexible: false,
  start_time: '09:00',
  end_time: '17:00',
  required_minutes: 480,
  grace_minutes: 15,
  break_minutes: 60,
  work_days: [0, 1, 2, 3, 4, 5, 6].filter((d) => !weekend.includes(d)),
  active: true,
})

export function shiftErrors(
  s: ShiftDraft,
): Partial<Record<'name_ar' | 'times' | 'required' | 'days' | 'numbers', string>> {
  const e: Partial<Record<'name_ar' | 'times' | 'required' | 'days' | 'numbers', string>> = {}
  if (s.name_ar.trim().length < 2) e.name_ar = 'commonRequired'
  if (!s.flexible) {
    if (!s.start_time || !s.end_time) e.times = 'commonRequired'
    else if (hhmm(s.start_time) === hhmm(s.end_time)) e.times = 'webShiftSameTimes'
  } else if (!s.required_minutes || s.required_minutes < 60 || s.required_minutes > 1440)
    e.required = 'webShiftRequiredInvalid'
  if (s.work_days.length === 0) e.days = 'webShiftNoDays'
  const bad = (n: number | null, max: number) => n != null && (!Number.isInteger(n) || n < 0 || n > max)
  if (bad(s.grace_minutes, 240) || bad(s.break_minutes, 240)) e.numbers = 'webShiftMinutesInvalid'
  return e
}

export function shiftPayload(s: ShiftDraft) {
  return {
    name_ar: s.name_ar.trim(),
    name_en: s.name_en?.trim() || null,
    flexible: s.flexible,
    start_time: s.flexible ? null : hhmm(s.start_time),
    end_time: s.flexible ? null : hhmm(s.end_time),
    required_minutes: s.flexible ? s.required_minutes : null,
    grace_minutes: s.grace_minutes,
    break_minutes: s.break_minutes,
    work_days: [...s.work_days].sort((a, b) => a - b),
    active: s.active,
  }
}

export function useShiftsAdmin() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'shifts-admin'),
    queryFn: async (): Promise<ShiftDraft[]> => {
      const { data, error } = await supabase
        .from('shifts')
        .select(
          'id, name_ar, name_en, flexible, start_time, end_time, required_minutes, grace_minutes, break_minutes, work_days, active',
        )
        .order('name_ar')
      if (error) throw error
      return (data ?? []) as ShiftDraft[]
    },
  })
}

export function useSaveShift() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (shift: ShiftDraft) => {
      const payload = shiftPayload(shift)
      const { error } = shift.id
        ? await supabase.from('shifts').update(payload).eq('id', shift.id)
        : await supabase.from('shifts').insert({ ...payload, tenant_id: s.tenantId! })
      if (error) throw error
    },
    onSuccess: () => {
      for (const k of ['shifts-admin', 'setup']) void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', k) })
    },
  })
}

// ── Leave policies (leave_types) ─────────────────────────────────────────────

export interface Tier {
  years: number
  days: number
}
export interface Accrual {
  per_year: number
  /** earns per_year pro rata, day by day from Jan 1 / the hire date (else the full year on Jan 1) */
  daily: boolean
  by_service_years: Tier[]
}
export interface LeaveTypeDraft {
  id: string | null
  code: string
  name_ar: string
  name_en: string | null
  paid: boolean
  tracks_balance: boolean
  requires_attachment: boolean
  requires_hr_approval: boolean
  counts_weekends: boolean
  allows_half_day: boolean
  accrual: Accrual
  /** who may request it (L8-3); checked by the server too */
  allowed_gender: 'female' | 'male' | 'all'
  carry_over_max: number | null
  expires_after_months: number | null
  max_days_per_request: number | null
  sort_order: number
  active: boolean
}

export function parseAccrual(j: Json | null | undefined): Accrual {
  const o = (j && typeof j === 'object' && !Array.isArray(j) ? j : {}) as Record<string, unknown>
  const tiers = Array.isArray(o.by_service_years) ? (o.by_service_years as Record<string, unknown>[]) : []
  return {
    per_year: typeof o.per_year === 'number' ? o.per_year : 0,
    daily: o.daily === true || (o.daily === undefined && o.monthly === true),
    by_service_years: tiers
      .map((t) => ({ years: Number(t.years), days: Number(t.days) }))
      .filter((t) => Number.isFinite(t.years) && Number.isFinite(t.days)),
  }
}

export const newLeaveType = (sort: number): LeaveTypeDraft => ({
  id: null,
  code: '',
  name_ar: '',
  name_en: null,
  paid: true,
  tracks_balance: true,
  requires_attachment: false,
  requires_hr_approval: true,
  counts_weekends: false,
  allows_half_day: true,
  accrual: { per_year: 0, daily: false, by_service_years: [] },
  allowed_gender: 'all',
  carry_over_max: null,
  expires_after_months: null,
  max_days_per_request: null,
  sort_order: sort,
  active: true,
})

type LeaveErr = 'name_ar' | 'code' | 'per_year' | 'tiers' | 'numbers'
export function leaveTypeErrors(t: LeaveTypeDraft, codes: string[]): Partial<Record<LeaveErr, string>> {
  const e: Partial<Record<LeaveErr, string>> = {}
  if (t.name_ar.trim().length < 2) e.name_ar = 'commonRequired'
  if (!t.id) {
    if (!/^[a-z][a-z0-9_]{1,30}$/.test(t.code)) e.code = 'webLeaveCodeInvalid'
    else if (codes.includes(t.code)) e.code = 'webLeaveCodeTaken'
  }
  const days = (n: number) => Number.isFinite(n) && n >= 0 && n <= 365
  if (t.tracks_balance && !days(t.accrual.per_year)) e.per_year = 'webDaysInvalid'
  const tiers = t.accrual.by_service_years
  if (tiers.some((x) => !days(x.days) || !Number.isInteger(x.years) || x.years < 1 || x.years > 60))
    e.tiers = 'webTierInvalid'
  else if (new Set(tiers.map((x) => x.years)).size !== tiers.length) e.tiers = 'webTierDuplicate'
  const opt = (n: number | null, max: number) => n != null && (!Number.isFinite(n) || n < 0 || n > max)
  if (opt(t.carry_over_max, 365) || opt(t.expires_after_months, 120) || opt(t.max_days_per_request, 365))
    e.numbers = 'webDaysInvalid'
  return e
}

export function leaveTypePayload(t: LeaveTypeDraft) {
  return {
    name_ar: t.name_ar.trim(),
    name_en: t.name_en?.trim() || null,
    paid: t.paid,
    tracks_balance: t.tracks_balance,
    requires_attachment: t.requires_attachment,
    requires_hr_approval: t.requires_hr_approval,
    counts_weekends: t.counts_weekends,
    allows_half_day: t.allows_half_day,
    accrual: {
      per_year: t.tracks_balance ? t.accrual.per_year : 0,
      daily: t.tracks_balance && t.accrual.daily,
      by_service_years: t.tracks_balance ? [...t.accrual.by_service_years].sort((a, b) => a.years - b.years) : [],
    } as unknown as Json,
    allowed_gender: t.allowed_gender,
    carry_over_max: t.tracks_balance ? t.carry_over_max : null,
    expires_after_months: t.tracks_balance ? t.expires_after_months : null,
    max_days_per_request: t.max_days_per_request,
    active: t.active,
  }
}

export function useLeaveTypesAdmin() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-types-admin'),
    queryFn: async (): Promise<LeaveTypeDraft[]> => {
      const { data, error } = await supabase
        .from('leave_types')
        .select(
          'id, code, name_ar, name_en, paid, tracks_balance, requires_attachment, requires_hr_approval, counts_weekends, allows_half_day, accrual, allowed_gender, carry_over_max, expires_after_months, max_days_per_request, sort_order, active',
        )
        .order('sort_order')
      if (error) throw error
      return (data ?? []).map((r) => ({
        ...r,
        accrual: parseAccrual(r.accrual),
        allowed_gender: r.allowed_gender as LeaveTypeDraft['allowed_gender'],
      }))
    },
  })
}

export function useSaveLeaveType() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (t: LeaveTypeDraft) => {
      const payload = leaveTypePayload(t)
      const { error } = t.id
        ? await supabase.from('leave_types').update(payload).eq('id', t.id)
        : await supabase
            .from('leave_types')
            .insert({ ...payload, code: t.code, sort_order: t.sort_order, tenant_id: s.tenantId! })
      if (error) throw error
    },
    onSuccess: () => {
      const t = s.tenantId ?? ''
      void qc.invalidateQueries({ queryKey: qk(t, 'leave-types-admin') })
      void qc.invalidateQueries({ queryKey: qk(t, 'leave-types') })
      void qc.invalidateQueries({ queryKey: qk(t, 'setup') })
    },
  })
}
