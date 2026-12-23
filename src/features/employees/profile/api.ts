import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export interface ProfileEmployee {
  id: string
  user_id: string | null
  employee_no: string | null
  full_name_ar: string
  full_name_en: string | null
  email: string | null
  phone: string | null
  job_title: string | null
  work_type: string
  hybrid_schedule: Record<string, 'office' | 'remote'> | null
  hired_at: string | null
  ended_on: string | null
  status: string
  department: { name_ar: string; name_en: string | null } | null
  manager: { id: string; full_name_ar: string; full_name_en: string | null } | null
  shift: { name_ar: string; name_en: string | null; start_time: string; end_time: string; flexible: boolean } | null
}
export interface Day {
  work_date: string
  status: string
  first_in: string | null
  last_out: string | null
  worked_minutes: number
  late_minutes: number
  overtime_minutes: number
  needs_regularization: boolean
  auto_closed: boolean
}
export interface Ev {
  work_date: string
  kind: 'in' | 'out'
  server_time: string
  site_id: string | null
  distance_m: number | null
  method: string | null
  channel: 'mobile' | 'web' | null
}
export interface Device {
  id: string
  platform: string | null
  model: string | null
  os_version: string | null
  status: 'active' | 'pending'
  requested_at: string | null
  approved_at: string | null
}
export interface LogRow extends Day {
  inEv: Ev | null
  outEv: Ev | null
  siteName: { name_ar: string; name_en: string | null } | null
}
export interface Profile {
  employee: ProfileEmployee
  today: Day | null
  log: LogRow[]
  stats: { presentDays: number; lateDays: number; lateMinutes: number; overtimeMinutes: number; projectMinutes: number }
  balances: {
    leave_type_id: string
    available: number
    entitled: number
    carried: number
    adjusted: number
    pending: number
    used: number
  }[]
  leaveTypes: { id: string; code: string; name_ar: string; name_en: string | null; tracks_balance: boolean }[]
  requests: {
    id: string
    leave_type_id: string
    start_date: string
    end_date: string
    working_days: number
    half_day: boolean
    status: string
    decision_note: string | null
  }[]
  device: Device | null
  pendingDevice: Device | null
}

const EMP =
  'id, user_id, employee_no, full_name_ar, full_name_en, email, phone, job_title, work_type, hybrid_schedule, hired_at, ended_on, status, manager_id, ' +
  'department:departments!employees_tenant_id_department_id_fkey(name_ar, name_en), ' +
  'shift:shifts!employees_shift_fk(name_ar, name_en, start_time, end_time, flexible)'

const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}

/** Everything the profile header + overview / attendance / leaves tabs need. RLS decides visibility. */
export function useProfile(id: string, today: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'profile', id, today),
    queryFn: async (): Promise<Profile> => {
      const since = addDays(today, -45)
      const monthStart = `${today.slice(0, 7)}-01`
      const year = Number(today.slice(0, 4))
      const [emp, days, evs, bal, types, reqs, devs, ts] = await Promise.all([
        supabase.from('employees').select(EMP).eq('id', id).single(),
        supabase
          .from('attendance_days')
          .select(
            'work_date, status, first_in, last_out, worked_minutes, late_minutes, overtime_minutes, needs_regularization, auto_closed',
          )
          .eq('employee_id', id)
          .gte('work_date', since)
          .order('work_date', { ascending: false }),
        supabase
          .from('attendance_events')
          .select('work_date, kind, server_time, site_id, distance_m, method, channel')
          .eq('employee_id', id)
          .eq('result', 'accepted')
          .gte('work_date', since)
          .order('server_time'),
        supabase
          .from('leave_balances')
          .select('leave_type_id, available, entitled, carried, adjusted, pending, used')
          .eq('employee_id', id)
          .eq('year', year),
        supabase
          .from('leave_types')
          .select('id, code, name_ar, name_en, tracks_balance')
          .eq('active', true)
          .order('sort_order'),
        supabase
          .from('leave_requests')
          .select('id, leave_type_id, start_date, end_date, working_days, half_day, status, decision_note')
          .eq('employee_id', id)
          .order('start_date', { ascending: false })
          .limit(20),
        supabase
          .from('devices')
          .select('id, platform, model, os_version, status, requested_at, approved_at')
          .eq('employee_id', id)
          .in('status', ['active', 'pending']),
        supabase.from('timesheet_entries').select('minutes').eq('employee_id', id).gte('work_date', monthStart),
      ])
      if (emp.error) throw emp.error
      for (const r of [days, evs, bal, types, reqs, devs, ts]) if (r.error) throw r.error
      const empRow = emp.data as unknown as Omit<ProfileEmployee, 'manager'> & { manager_id: string | null }
      // Self-referencing FK can't be embedded by PostgREST → fetch the manager separately.
      const mgr = empRow.manager_id
        ? await supabase
            .from('employees')
            .select('id, full_name_ar, full_name_en')
            .eq('id', empRow.manager_id)
            .maybeSingle()
        : { data: null, error: null }
      if (mgr.error) throw mgr.error
      const events = (evs.data ?? []) as Ev[]
      const siteIds = [...new Set(events.map((e) => e.site_id).filter((x): x is string => !!x))]
      const sites = siteIds.length
        ? await supabase.from('site_list').select('id, name_ar, name_en').in('id', siteIds)
        : { data: [], error: null }
      if (sites.error) throw sites.error
      const siteOf = new Map(
        (sites.data ?? []).map((x) => [x.id as string, x as { name_ar: string; name_en: string | null }]),
      )
      const dayRows = (days.data ?? []) as Day[]
      const log: LogRow[] = dayRows.map((d) => {
        const de = events.filter((e) => e.work_date === d.work_date)
        const inEv = de.find((e) => e.kind === 'in') ?? null
        const outEv = [...de].reverse().find((e) => e.kind === 'out') ?? null
        return { ...d, inEv, outEv, siteName: inEv?.site_id ? (siteOf.get(inEv.site_id) ?? null) : null }
      })
      const month = dayRows.filter((d) => d.work_date >= monthStart)
      const devices = (devs.data ?? []) as Device[]
      return {
        employee: { ...empRow, manager: mgr.data ?? null },
        today: dayRows.find((d) => d.work_date === today) ?? null,
        log: log.filter((d) => d.status !== 'weekend' && d.status !== 'holiday'),
        stats: {
          presentDays: month.filter((d) => ['present', 'late', 'remote', 'field'].includes(d.status)).length,
          lateDays: month.filter((d) => d.status === 'late').length,
          lateMinutes: month.reduce((a, d) => a + (d.late_minutes ?? 0), 0),
          overtimeMinutes: month.reduce((a, d) => a + (d.overtime_minutes ?? 0), 0),
          projectMinutes: (ts.data ?? []).reduce((a, r) => a + (r.minutes ?? 0), 0),
        },
        balances: (bal.data ?? []) as Profile['balances'],
        leaveTypes: (types.data ?? []) as Profile['leaveTypes'],
        requests: (reqs.data ?? []) as Profile['requests'],
        device: devices.find((d) => d.status === 'active') ?? null,
        pendingDevice: devices.find((d) => d.status === 'pending') ?? null,
      }
    },
  })
}
