import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { addDays } from '@/features/projects/logic'

export interface LeaveType {
  id: string
  code: string
  name_ar: string
  name_en: string | null
  tracks_balance: boolean
  requires_attachment: boolean
  allows_half_day: boolean
  max_days_per_request: number | null
  sort_order: number
  /** {per_year, by_service_years, daily} — only `daily` is read here */
  accrual?: { daily?: boolean } | null
  allowed_gender?: 'female' | 'male' | 'all'
}
export interface Balance {
  leave_type_id: string
  year: number
  entitled: number
  carried: number
  adjusted: number
  used: number
  pending: number
  available: number
}
export interface MyRequest {
  id: string
  leave_type_id: string
  start_date: string
  end_date: string
  half_day: boolean
  half_day_part: string | null
  working_days: number
  reason: string | null
  attachment_path: string | null
  status: string
  decision_note: string | null
  created_at: string
}
export interface Holiday {
  date: string
  name_ar: string
  name_en: string | null
}
export interface MyLeaves {
  types: LeaveType[]
  balances: Balance[]
  requests: MyRequest[]
  holidays: Holiday[]
}

export interface PersonRef {
  employee_id?: string
  full_name_ar?: string
  full_name_en?: string | null
}
export interface Preview {
  working_days: number
  tracks_balance: boolean
  balance_before: number | null
  balance_after: number | null
  requires_attachment: boolean
  conflicts: (PersonRef & { start_date: string; end_date: string; status: string })[]
  team: { size: number; min_present: number; min_presence: number | null; ok: boolean } | null
  /** next year on a daily-accrual type: the balance is the expected one on the start date (D24) */
  projected?: boolean
  approval_path: (PersonRef & { step: 'employee' | 'manager' | 'hr' | 'executive' | 'none' })[]
  errors: string[]
  can_submit: boolean
}

/** Leave types the employee may request (the server refuses the others too — `gender_not_allowed`).
 * Gender not set yet → only types for everyone. */
export function visibleTypes(types: LeaveType[], gender: string | null): LeaveType[] {
  return types.filter((t) => !t.allowed_gender || t.allowed_gender === 'all' || t.allowed_gender === gender)
}

export function useMyLeaves(today: string) {
  const s = useSession()
  const year = Number(today.slice(0, 4))
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'my-leaves', s.employeeId, year),
    enabled: !!s.employeeId,
    queryFn: async (): Promise<MyLeaves> => {
      const emp = s.employeeId!
      const [types, bal, reqs, hol, me] = await Promise.all([
        supabase
          .from('leave_types')
          .select(
            'id, code, name_ar, name_en, tracks_balance, requires_attachment, allows_half_day, max_days_per_request, sort_order, accrual, allowed_gender',
          )
          .eq('active', true)
          .order('sort_order'),
        supabase
          .from('leave_balances')
          .select('leave_type_id, year, entitled, carried, adjusted, used, pending, available')
          .eq('employee_id', emp)
          .eq('year', year),
        supabase
          .from('leave_requests')
          .select(
            'id, leave_type_id, start_date, end_date, half_day, half_day_part, working_days, reason, attachment_path, status, decision_note, created_at',
          )
          .eq('employee_id', emp)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('holidays').select('date, name_ar, name_en').gte('date', today).order('date').limit(12),
        supabase.from('employees').select('gender').eq('id', emp).single(),
      ])
      for (const r of [types, bal, reqs, hol, me]) if (r.error) throw r.error
      return {
        types: visibleTypes((types.data ?? []) as LeaveType[], me.data?.gender ?? null),
        balances: (bal.data ?? []) as Balance[],
        requests: (reqs.data ?? []) as MyRequest[],
        holidays: (hol.data ?? []) as Holiday[],
      }
    },
  })
}

export interface Draft {
  type: string
  start: string
  end: string
  halfDay: boolean
}

/** Sick leave is often reported after the fact; every other type starts today or later (D28, enforced by the server). */
export const SICK_BACK_DAYS = 7
export const earliestStart = (code: string | undefined, today: string) =>
  code === 'sick' ? addDays(today, -SICK_BACK_DAYS) : today
/** Balances open one year ahead, so requests end by 31 December next year. */
export const latestEnd = (today: string) => `${Number(today.slice(0, 4)) + 1}-12-31`

/** Live preview: re-runs as the draft changes; keeps the last answer on screen while loading. */
export function useLeavePreview(d: Draft) {
  const s = useSession()
  const ready = !!d.type && !!d.start && !!d.end && d.end >= d.start
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-preview', d.type, d.start, d.end, d.halfDay),
    enabled: ready,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    queryFn: async (): Promise<Preview> => {
      const { data, error } = await supabase.rpc('leave_request_preview', {
        p_type: d.type,
        p_start: d.start,
        p_end: d.end,
        p_half_day: d.halfDay,
      })
      if (error) throw error
      return data as unknown as Preview
    },
  })
}

export const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/webp']
export const ATTACHMENT_MAX = 10 * 1024 * 1024

/** `<tenant>/<employee>/<uuid>.<ext>` in the private `attachments` bucket. */
export function attachmentPath(tenant: string, employee: string, file: File, id: string = crypto.randomUUID()) {
  const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
  return `${tenant}/${employee}/leave-${id}.${ext}`
}

export function useSubmitLeave() {
  const qc = useQueryClient()
  const s = useSession()
  return useMutation({
    mutationFn: async (i: Draft & { halfDayPart: 'am' | 'pm' | null; reason: string; file: File | null }) => {
      let path: string | null = null
      if (i.file) {
        path = attachmentPath(s.tenantId!, s.employeeId!, i.file)
        const up = await supabase.storage
          .from('attachments')
          .upload(path, i.file, { contentType: i.file.type, upsert: false })
        if (up.error) throw up.error
      }
      const { data, error } = await supabase.rpc('submit_leave_request', {
        p_type: i.type,
        p_start: i.start,
        p_end: i.halfDay ? i.start : i.end,
        p_half_day: i.halfDay,
        p_half_day_part: i.halfDay ? i.halfDayPart : null,
        p_reason: i.reason.trim() || null,
        p_attachment_path: path,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'my-leaves') }),
  })
}

export function useCancelLeave() {
  const qc = useQueryClient()
  const s = useSession()
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('cancel_leave_request', { p_request: id })
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'my-leaves') }),
  })
}

export const isPending = (status: string) => status === 'pending_manager' || status === 'pending_hr'
