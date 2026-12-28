import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { isHr } from '@/lib/auth'
import { qk } from '@/lib/queryClient'
import type { LeaveTypeDraft } from '@/features/settings/policies'

export const STEPS = ['site', 'shift', 'departments', 'leaveTypes', 'holidays', 'employees'] as const
export type StepKey = (typeof STEPS)[number]
export type SetupCounts = Record<StepKey, number>
export interface Step {
  key: StepKey
  n: number
  done: boolean
  optional: boolean
}

/** Progress is read from the company's data, nothing is stored. The first person is the admin, so people start at 2. */
export function setupSteps(c: SetupCounts): { steps: Step[]; done: number; total: number; ready: boolean } {
  const steps = STEPS.map((key) => ({
    key,
    n: c[key],
    done: c[key] >= (key === 'employees' ? 2 : 1),
    optional: key === 'departments',
  }))
  const required = steps.filter((s) => !s.optional)
  const done = required.filter((s) => s.done).length
  return { steps, done, total: required.length, ready: done === required.length }
}

const COUNT = { count: 'exact', head: true } as const

export function useSetup() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'setup'),
    enabled: isHr(s),
    // people come back here right after finishing a step
    staleTime: 0,
    queryFn: async () => {
      const res = await Promise.all([
        supabase.from('sites').select('id', COUNT).eq('active', true),
        supabase.from('shifts').select('id', COUNT).eq('active', true),
        supabase.from('departments').select('id', COUNT).eq('active', true),
        supabase.from('leave_types').select('id', COUNT).eq('active', true),
        supabase.from('holidays').select('id', COUNT),
        supabase.from('employees').select('id', COUNT).neq('status', 'terminated'),
      ])
      const c = {} as SetupCounts
      res.forEach((r, i) => {
        if (r.error) throw r.error
        // a missing count must not read as an empty company
        if (r.count === null || r.count === undefined) throw new Error('count missing')
        c[STEPS[i]!] = r.count
      })
      return setupSteps(c)
    },
  })
}

export type LeavePreset = Omit<LeaveTypeDraft, 'id' | 'active' | 'sort_order'> & { color_role: string }

const base = {
  paid: true,
  tracks_balance: true,
  requires_attachment: false,
  requires_hr_approval: true,
  counts_weekends: false,
  allows_half_day: true,
  allowed_gender: 'all',
  carry_over_max: null,
  expires_after_months: null,
  max_days_per_request: null,
  color_role: 'leave',
} as const
const days = (per_year: number) => ({ per_year, daily: false, by_service_years: [] })

/** A starting point to review, not legal advice: the days are the company's policy (Q4). */
export const LEAVE_PRESETS: readonly LeavePreset[] = [
  {
    ...base,
    code: 'annual',
    name_ar: 'سنوية',
    name_en: 'Annual',
    accrual: { per_year: 21, daily: true, by_service_years: [{ years: 10, days: 30 }] },
    carry_over_max: 5,
    expires_after_months: 3,
  },
  {
    ...base,
    code: 'casual',
    name_ar: 'عارضة',
    name_en: 'Casual',
    accrual: days(6),
    max_days_per_request: 2,
    requires_hr_approval: false,
  },
  {
    ...base,
    code: 'sick',
    name_ar: 'مرضية',
    name_en: 'Sick',
    accrual: days(15),
    requires_attachment: true,
    requires_hr_approval: false,
    color_role: 'absent',
  },
  {
    ...base,
    code: 'comp_off',
    name_ar: 'بديلة',
    name_en: 'Comp-off',
    accrual: days(0),
    expires_after_months: 2,
    color_role: 'remote',
  },
  {
    ...base,
    code: 'unpaid',
    name_ar: 'بدون مرتب',
    name_en: 'Unpaid',
    accrual: days(0),
    paid: false,
    tracks_balance: false,
    color_role: 'holiday',
  },
  {
    ...base,
    code: 'maternity',
    name_ar: 'أمومة',
    name_en: 'Maternity',
    accrual: days(90),
    max_days_per_request: 90,
    allowed_gender: 'female',
    requires_attachment: true,
  },
  {
    ...base,
    code: 'bereavement',
    name_ar: 'وفاة',
    name_en: 'Bereavement',
    accrual: days(3),
    max_days_per_request: 3,
    requires_hr_approval: false,
    color_role: 'holiday',
  },
  {
    ...base,
    code: 'mission',
    name_ar: 'مأمورية',
    name_en: 'Mission',
    accrual: days(0),
    tracks_balance: false,
    requires_hr_approval: false,
    color_role: 'field',
  },
]

/** The reviewed days. A type taken in one go (maternity, bereavement) keeps its limit equal to its days. */
export function withDays(p: LeavePreset, perYear: number): LeavePreset {
  const oneGo = p.max_days_per_request !== null && p.max_days_per_request === p.accrual.per_year
  return {
    ...p,
    accrual: { ...p.accrual, per_year: perYear },
    max_days_per_request: oneGo ? perYear || null : p.max_days_per_request,
  }
}
export const daysOk = (text: string) => /^\d{1,3}(\.5)?$/.test(text.trim()) && Number(text) <= 365

/** Adds the set in one go; types the company already has are never changed (server rule). */
export function useAddLeaveTypes() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (types: LeavePreset[]) => {
      const { data, error } = await supabase.rpc('add_leave_types', { p_types: types as never })
      if (error) throw error
      return data as { added: number; kept: number }
    },
    onSuccess: () => {
      for (const k of ['setup', 'missing', 'leave-types-admin', 'leave-types', 'leave-balances'])
        void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', k) })
    },
  })
}
