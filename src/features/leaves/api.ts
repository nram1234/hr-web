import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { monthRange } from '@/features/me/attendance/api'

export const LEAVE_TABS = ['requests', 'balances', 'holidays', 'policies'] as const
export type LeaveTab = (typeof LEAVE_TABS)[number]

export interface QueueRequest {
  id: string
  employee_id: string
  leave_type_id: string
  start_date: string
  end_date: string
  half_day: boolean
  working_days: number
  reason: string | null
  attachment_path: string | null
  status: string
  created_at: string
}
export interface CalEntry {
  id: string
  employee_id: string
  leave_type_id: string
  start_date: string
  end_date: string
  status: string
  department_id: string | null
}
export interface Emp {
  id: string
  full_name_ar: string
  full_name_en: string | null
  department_id: string | null
}
export interface LeaveType {
  id: string
  name_ar: string
  name_en: string | null
  tracks_balance: boolean
  sort_order: number
}
export interface Balance {
  id: string
  employee_id: string
  leave_type_id: string
  year: number
  entitled: number
  carried: number
  adjusted: number
  used: number
  pending: number
  available: number | null
}
export interface Holiday {
  id: string
  date: string
  name_ar: string
  name_en: string | null
}

async function directory(ids: string[]): Promise<Map<string, Emp>> {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map()
  const { data, error } = await supabase
    .from('employee_directory')
    .select('id, full_name_ar, full_name_en, department_id')
    .in('id', unique)
  if (error) throw error
  return new Map((data ?? []).map((e) => [e.id!, e as Emp]))
}

/** Same-department overlaps for a request (other people only). */
export function conflictsFor(r: QueueRequest, dept: string | null | undefined, cal: CalEntry[]): CalEntry[] {
  if (!dept) return []
  return cal.filter(
    (c) =>
      c.id !== r.id &&
      c.employee_id !== r.employee_id &&
      c.department_id === dept &&
      c.end_date >= r.start_date &&
      c.start_date <= r.end_date,
  )
}

/** Pending queue (manager + HR stage), which of them this person may decide (server rule), with balances of the request's year, overlaps and people on leave today. */
export function useLeaveQueue(today: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-queue', today),
    queryFn: async () => {
      const [req, mine] = await Promise.all([
        supabase
          .from('leave_requests')
          .select(
            'id, employee_id, leave_type_id, start_date, end_date, half_day, working_days, reason, attachment_path, status, created_at',
          )
          .in('status', ['pending_manager', 'pending_hr'])
          .order('created_at'),
        supabase.rpc('decidable_leave_requests'),
      ])
      if (req.error) throw req.error
      if (mine.error) throw mine.error
      const requests = (req.data ?? []) as QueueRequest[]
      const from = [today, ...requests.map((r) => r.start_date)].sort()[0]!
      const to = [today, ...requests.map((r) => r.end_date)].sort().at(-1)!
      const ids = [...new Set(requests.map((r) => r.employee_id))]
      const [cal, bal] = await Promise.all([
        supabase
          .from('leave_calendar')
          .select('id, employee_id, leave_type_id, start_date, end_date, status, department_id')
          .lte('start_date', to)
          .gte('end_date', from),
        ids.length
          ? supabase
              .from('leave_balances')
              .select('id, employee_id, leave_type_id, year, entitled, carried, adjusted, used, pending, available')
              .in('employee_id', ids)
          : Promise.resolve({ data: [] as Balance[], error: null }),
      ])
      if (cal.error) throw cal.error
      if (bal.error) throw bal.error
      const calendar = (cal.data ?? []) as CalEntry[]
      const people = await directory([...ids, ...calendar.map((c) => c.employee_id)])
      const balances = new Map(
        ((bal.data ?? []) as Balance[]).map((b) => [`${b.employee_id}:${b.leave_type_id}:${b.year}`, b]),
      )
      const onLeaveToday = new Set(
        calendar
          .filter((c) => c.status === 'approved' && c.start_date <= today && c.end_date >= today)
          .map((c) => c.employee_id),
      ).size
      return { requests, decidable: new Set(mine.data ?? []), calendar, people, balances, onLeaveToday }
    },
  })
}

export const balanceOf = (balances: Map<string, Balance>, r: QueueRequest) =>
  balances.get(`${r.employee_id}:${r.leave_type_id}:${r.start_date.slice(0, 4)}`)

export function useLeaveTypes() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-types'),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LeaveType[]> => {
      const { data, error } = await supabase
        .from('leave_types')
        .select('id, name_ar, name_en, tracks_balance, sort_order')
        .eq('active', true)
        .order('sort_order')
      if (error) throw error
      return (data ?? []) as LeaveType[]
    },
  })
}

export interface BulkResult {
  decided: string[]
  skipped: string[]
}

/** The server decides what the caller may decide (any stage, never their own) and skips the rest. */
export function useBulkDecide() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, approve, note }: { ids: string[]; approve: boolean; note: string }) => {
      const { data, error } = await supabase.rpc('hr_bulk_decide_leaves', {
        p_requests: ids,
        p_approve: approve,
        p_note: note || null,
      })
      if (error) throw error
      const r = (data ?? {}) as Partial<BulkResult>
      return { decided: r.decided ?? [], skipped: r.skipped ?? [] }
    },
    onSuccess: () => {
      const t = s.tenantId ?? ''
      void qc.invalidateQueries({ queryKey: qk(t, 'leave-queue') })
      void qc.invalidateQueries({ queryKey: qk(t, 'leave-month') })
      void qc.invalidateQueries({ queryKey: qk(t, 'leave-approved') })
      void qc.invalidateQueries({ queryKey: qk(t, 'leave-balances') })
    },
  })
}

/** Approved leaves touching a month, and which of them this person may cancel (server rule, D25). */
export function useApprovedLeaves(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-approved', month),
    queryFn: async () => {
      const [from, to] = monthRange(month)
      const [req, mine] = await Promise.all([
        supabase
          .from('leave_requests')
          .select(
            'id, employee_id, leave_type_id, start_date, end_date, half_day, working_days, reason, attachment_path, status, created_at',
          )
          .eq('status', 'approved')
          .lte('start_date', to)
          .gte('end_date', from)
          .order('start_date'),
        supabase.rpc('cancellable_leave_requests', { p_from: from, p_to: to }),
      ])
      if (req.error) throw req.error
      if (mine.error) throw mine.error
      const requests = ((req.data ?? []) as QueueRequest[]).filter((r) => r.status === 'approved')
      return {
        requests,
        cancellable: new Set(mine.data ?? []),
        people: await directory(requests.map((r) => r.employee_id)),
      }
    },
  })
}

/** Cancels an approved leave: the server gives the days back and undoes the attendance days. */
export function useHrCancelLeave() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc('hr_cancel_leave_request', { p_request: id, p_reason: reason })
      if (error) throw error
    },
    // also after a refusal: someone else may have changed it
    onSettled: () => {
      for (const k of ['leave-approved', 'leave-queue', 'leave-month', 'leave-balances'])
        void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', k) })
    },
  })
}

/** People on leave per day of a month (approved requests). */
export function leaveCounts(month: string, entries: Pick<CalEntry, 'employee_id' | 'start_date' | 'end_date'>[]) {
  const to = monthRange(month)[1]
  const out = new Map<string, number>()
  for (let d = 1; d <= Number(to.slice(8)); d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`
    out.set(
      date,
      new Set(entries.filter((e) => e.start_date <= date && e.end_date >= date).map((e) => e.employee_id)).size,
    )
  }
  return out
}

export function useLeaveMonth(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-month', month),
    queryFn: async () => {
      const [from, to] = monthRange(month)
      const { data, error } = await supabase
        .from('leave_calendar')
        .select('id, employee_id, leave_type_id, start_date, end_date, status, department_id')
        .eq('status', 'approved')
        .lte('start_date', to)
        .gte('end_date', from)
      if (error) throw error
      return leaveCounts(month, (data ?? []) as CalEntry[])
    },
  })
}

export function useHolidays() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'holidays'),
    queryFn: async (): Promise<Holiday[]> => {
      const { data, error } = await supabase.from('holidays').select('id, date, name_ar, name_en').order('date')
      if (error) throw error
      return (data ?? []) as Holiday[]
    },
  })
}

export function useHolidayMutations() {
  const s = useSession()
  const qc = useQueryClient()
  const done = () => {
    for (const k of ['holidays', 'setup']) void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', k) })
  }
  const add = useMutation({
    mutationFn: async (h: { date: string; name_ar: string; name_en: string | null }) => {
      const { error } = await supabase.from('holidays').insert({ ...h, tenant_id: s.tenantId! })
      if (error) throw error
    },
    onSuccess: done,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('holidays').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  return { add, remove }
}

export function useBalances(year: number) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'leave-balances', year),
    queryFn: async () => {
      const rows: Balance[] = []
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
          .from('leave_balances')
          .select('id, employee_id, leave_type_id, year, entitled, carried, adjusted, used, pending, available')
          .eq('year', year)
          .order('employee_id')
          .range(offset, offset + 999)
        if (error) throw error
        rows.push(...((data ?? []) as Balance[]))
        if ((data ?? []).length < 1000) break
      }
      return { rows, people: await directory(rows.map((r) => r.employee_id)) }
    },
  })
}

/** HR adjustment of a balance (the audit trigger records who and what). */
export function useAdjustBalance() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, adjusted }: { id: string; adjusted: number }) => {
      const { error } = await supabase.from('leave_balances').update({ adjusted }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'leave-balances') }),
  })
}
