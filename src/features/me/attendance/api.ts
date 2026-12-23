import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export interface MonthDay {
  work_date: string
  status: string
  /** half of the day is an approved leave; the status covers the other half */
  half_leave: boolean
  first_in: string | null
  last_out: string | null
  worked_minutes: number
  late_minutes: number
  needs_regularization: boolean
}
export interface MyMonth {
  days: MonthDay[]
  webDates: Set<string>
  regs: { work_date: string; status: string; requested_in: string | null; requested_out: string | null }[]
  holidays: { date: string; name_ar: string; name_en: string | null }[]
}

export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate()
  return [`${month}-01`, `${month}-${String(last).padStart(2, '0')}`]
}

export function useMyMonth(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'my-month', s.employeeId, month),
    enabled: !!s.employeeId,
    queryFn: async (): Promise<MyMonth> => {
      const [from, to] = monthRange(month)
      const emp = s.employeeId!
      const [days, ev, regs, hol] = await Promise.all([
        supabase
          .from('attendance_days')
          .select(
            'work_date, status, half_leave, first_in, last_out, worked_minutes, late_minutes, needs_regularization',
          )
          .eq('employee_id', emp)
          .gte('work_date', from)
          .lte('work_date', to)
          .order('work_date', { ascending: false }),
        supabase
          .from('attendance_events')
          .select('work_date')
          .eq('employee_id', emp)
          .eq('channel', 'web')
          .eq('result', 'accepted')
          .gte('work_date', from)
          .lte('work_date', to),
        supabase
          .from('regularization_requests')
          .select('work_date, status, requested_in, requested_out')
          .eq('employee_id', emp)
          .gte('work_date', from)
          .lte('work_date', to),
        supabase.from('holidays').select('date, name_ar, name_en').gte('date', from).lte('date', to),
      ])
      for (const r of [days, ev, regs, hol]) if (r.error) throw r.error
      return {
        days: (days.data ?? []) as MonthDay[],
        webDates: new Set((ev.data ?? []).map((e) => e.work_date)),
        regs: (regs.data ?? []) as MyMonth['regs'],
        holidays: (hol.data ?? []) as MyMonth['holidays'],
      }
    },
  })
}

/** D23 limits. The server checks them all; here they only save a round trip. */
export const REG_MAX_DAYS = 31
const REG_MAX_HOURS = 16

/** yyyy-mm-dd + n days. */
export function shiftDate(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** A check-out at or before the check-in is the next morning (night shift). */
export const isNextDay = (inTime: string, outTime: string) => !!inTime && !!outTime && outTime <= inTime

export function tooLong(inTime: string, outTime: string): boolean {
  if (!inTime || !outTime) return false
  const min = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5))
  return min(outTime) - min(inTime) + (isNextDay(inTime, outTime) ? 1440 : 0) > REG_MAX_HOURS * 60
}

export function useSubmitRegularization() {
  const qc = useQueryClient()
  const s = useSession()
  return useMutation({
    mutationFn: async (i: {
      workDate: string
      requestedIn: string | null
      requestedOut: string | null
      reason: string
    }) => {
      const { data, error } = await supabase.rpc('submit_regularization', {
        p_work_date: i.workDate,
        p_requested_in: i.requestedIn,
        p_requested_out: i.requestedOut,
        p_reason: i.reason,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'my-month') }),
  })
}

/** Summary tiles for the month. */
export function summarize(days: MonthDay[]) {
  const count = (is: (d: MonthDay) => boolean) => days.filter(is).reduce((s, d) => s + (d.half_leave ? 0.5 : 1), 0)
  const half = (d: MonthDay) => d.status === 'half_day' && !!d.first_in
  return {
    present: count((d) => ['present', 'remote', 'field'].includes(d.status) || (half(d) && !d.late_minutes)),
    late: count((d) => d.status === 'late' || (half(d) && d.late_minutes > 0)),
    absent: count((d) => d.status === 'absent'),
    leave: count((d) => d.status === 'leave' || d.half_leave),
    worked: days.reduce((s, d) => s + d.worked_minutes, 0),
  }
}
