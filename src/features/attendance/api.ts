import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import type { Tone } from '@/components/StatusChip'
import { monthRange } from '@/features/me/attendance/api'

export const TABS = ['live', 'monthly', 'regularizations', 'exceptions'] as const
export type Tab = (typeof TABS)[number]

export interface Person {
  id: string
  full_name_ar: string
  full_name_en: string | null
  manager_id?: string | null
}
export interface SiteRow {
  id: string
  name_ar: string
  name_en: string | null
  kind: string
  radius_m: number
  lat: number
  lng: number
}
export interface LiveEvent {
  id: string
  employee_id: string
  kind: string
  server_time: string
  captured_offline_at: string | null
  uploaded_late: boolean
  distance_m: number | null
  site_id: string | null
  method: string
  is_mock: boolean
  result: string
  reject_reason: string | null
  channel: string
}
export interface LivePoint {
  id: string
  lat: number
  lng: number
}
export interface LiveBoard {
  events: LiveEvent[] // newest first
  points: Map<string, LivePoint> // event id → coordinates (privacy view)
  dayStatus: Map<string, string> // employee id → today's status
  people: Map<string, Person>
}

const EVENT_COLUMNS =
  'id, employee_id, kind, server_time, captured_offline_at, uploaded_late, distance_m, site_id, method, is_mock, result, reject_reason, channel'

/** Directory names for a set of employees (RLS scopes the rows). */
async function peopleOf(ids: string[]): Promise<Map<string, Person>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const { data, error } = await supabase
    .from('employee_directory')
    .select('id, full_name_ar, full_name_en, manager_id')
    .in('id', unique)
  if (error) throw error
  return new Map((data ?? []).map((p) => [p.id!, p as Person]))
}

/** Active sites with coordinates (site_list view). */
export function useSites() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'sites'),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<SiteRow[]> => {
      const { data, error } = await supabase
        .from('site_list')
        .select('id, name_ar, name_en, kind, radius_m, lat, lng')
        .eq('active', true)
        .order('name_ar')
      if (error) throw error
      return (data ?? []).filter((r) => r.lat != null && r.lng != null) as SiteRow[]
    },
  })
}

/** Today's check-ins: events (no coordinates) + coordinates from the privacy view + day statuses + names. */
export function useLiveBoard(today: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'live-board', today),
    queryFn: async (): Promise<LiveBoard> => {
      const [ev, loc, days] = await Promise.all([
        supabase
          .from('attendance_events')
          .select(EVENT_COLUMNS)
          .eq('work_date', today)
          .order('server_time', { ascending: false })
          .limit(500),
        supabase.from('attendance_event_locations').select('id, lat, lng').eq('work_date', today),
        supabase.from('attendance_days').select('employee_id, status').eq('work_date', today),
      ])
      for (const r of [ev, loc, days]) if (r.error) throw r.error
      const events = (ev.data ?? []) as LiveEvent[]
      return {
        events,
        points: new Map(
          (loc.data ?? []).filter((l) => l.lat != null && l.lng != null).map((l) => [l.id!, l as LivePoint]),
        ),
        dayStatus: new Map((days.data ?? []).map((d) => [d.employee_id, d.status as string])),
        people: await peopleOf(events.map((e) => e.employee_id)),
      }
    },
  })
}

/**
 * Realtime: any attendance row of the tenant changes → refetch the board (debounced).
 * The channel is removed when the page unmounts.
 */
export function useLiveRealtime(today: string) {
  const s = useSession()
  const qc = useQueryClient()
  const tenant = s.tenantId ?? ''
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!tenant) return
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: qk(tenant, 'live-board', today) })
        void qc.invalidateQueries({ queryKey: qk(tenant, 'attendance-exceptions') })
      }, 600)
    }
    const filter = `tenant_id=eq.${tenant}`
    const ch = supabase
      .channel(`live-attendance:${tenant}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_events', filter }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_days', filter }, refresh)
      .subscribe()
    return () => {
      if (timer.current) clearTimeout(timer.current)
      void supabase.removeChannel(ch)
    }
  }, [qc, tenant, today])
}

/** Colour + label of an event on the map / feed (mirrors the Dashboard's eventTone). */
export function eventTone(e: LiveEvent, day: string | undefined): { tone: Tone; key: string; feed: string } {
  if (e.result === 'rejected') return { tone: 'absent', key: 'statusRejected', feed: 'text-coral' }
  if (e.result === 'pending_exception') return { tone: 'absent', key: 'statusOutOfZone', feed: 'text-coral' }
  if (e.uploaded_late) return { tone: 'holiday', key: 'statusLateUpload', feed: 'text-sidebar-muted' }
  if (e.site_id == null) return { tone: 'remote', key: 'statusRemote', feed: 'text-sidebar-soft' }
  if (e.kind === 'in' && day === 'late') return { tone: 'late', key: 'statusLate', feed: 'text-gold' }
  return { tone: 'ok', key: 'statusOnTime', feed: 'text-mint' }
}

/** CSS var for a map point of that tone. */
export const POINT_VAR: Record<Tone, string> = {
  ok: 'ok',
  late: 'lt',
  absent: 'ab',
  remote: 'rm',
  holiday: 'hd',
  leave: 'lv',
  field: 'fd',
  brand: 'br',
}

/** Latest check-in per employee that has coordinates — one dot per person. */
export function mapPoints(b: LiveBoard): { event: LiveEvent; point: LivePoint }[] {
  const seen = new Set<string>()
  const out: { event: LiveEvent; point: LivePoint }[] = []
  for (const e of b.events) {
    if (e.kind !== 'in' || seen.has(e.employee_id)) continue
    seen.add(e.employee_id)
    const p = b.points.get(e.id)
    if (p) out.push({ event: e, point: p })
  }
  return out
}

// ── W-19: monthly log, regularizations, exceptions ───────────────────────────

export interface MonthRow {
  employee_id: string
  present: number
  lateDays: number
  lateMinutes: number
  absent: number
  leave: number
  worked: number
  overtime: number
}
interface DayLite {
  employee_id: string
  status: string
  /** half of the day is an approved leave; the status covers the other half */
  half_leave: boolean
  first_in: string | null
  late_minutes: number
  worked_minutes: number
  overtime_minutes: number
}

/** attendance_days of a month → one row per employee. */
export function summarizeMonth(days: DayLite[]): MonthRow[] {
  const rows = new Map<string, MonthRow>()
  for (const d of days) {
    let r = rows.get(d.employee_id)
    if (!r) {
      r = {
        employee_id: d.employee_id,
        present: 0,
        lateDays: 0,
        lateMinutes: 0,
        absent: 0,
        leave: 0,
        worked: 0,
        overtime: 0,
      }
      rows.set(d.employee_id, r)
    }
    const part = d.half_leave ? 0.5 : 1
    if (['present', 'late', 'remote', 'field'].includes(d.status) || (d.status === 'half_day' && d.first_in))
      r.present += part
    else if (d.status === 'absent') r.absent += part
    if (d.status === 'leave' || d.half_leave) r.leave += part
    if (d.late_minutes > 0) r.lateDays++
    r.lateMinutes += d.late_minutes
    r.worked += d.worked_minutes
    r.overtime += d.overtime_minutes
  }
  return [...rows.values()]
}

export function useMonthlyLog(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'attendance-month', month),
    queryFn: async () => {
      const [from, to] = monthRange(month)
      const days: DayLite[] = []
      // PostgREST caps a response at 1000 rows → page through.
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
          .from('attendance_days')
          .select('employee_id, status, half_leave, first_in, late_minutes, worked_minutes, overtime_minutes')
          .gte('work_date', from)
          .lte('work_date', to)
          .order('work_date')
          .order('employee_id')
          .range(offset, offset + 999)
        if (error) throw error
        days.push(...((data ?? []) as DayLite[]))
        if ((data ?? []).length < 1000) break
      }
      const rows = summarizeMonth(days)
      const people = await peopleOf(rows.map((r) => r.employee_id))
      return { rows, people }
    },
  })
}

export interface RegRow {
  id: string
  employee_id: string
  work_date: string
  requested_in: string | null
  requested_out: string | null
  reason: string
  status: string
  created_at: string
}

/** Open corrections. `decidable` = the ones this person may decide (server rule: never their own, D22). */
export function useRegularizations() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'attendance-regularizations'),
    queryFn: async () => {
      const [list, mine] = await Promise.all([
        supabase
          .from('regularization_requests')
          .select('id, employee_id, work_date, requested_in, requested_out, reason, status, created_at')
          .in('status', ['pending_manager', 'pending_hr'])
          .order('created_at'),
        supabase.rpc('decidable_regularizations'),
      ])
      if (list.error) throw list.error
      if (mine.error) throw mine.error
      const rows = (list.data ?? []) as RegRow[]
      return { rows, decidable: new Set(mine.data ?? []), people: await peopleOf(rows.map((r) => r.employee_id)) }
    },
  })
}

export interface ExceptionRow {
  id: string
  employee_id: string
  kind: string
  server_time: string
  distance_m: number | null
  site_id: string | null
  exception_reason: string | null
  channel: string
}

/** Out-of-zone attempts waiting for a decision. `decidable` as above. */
export function useExceptions() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'attendance-exceptions'),
    queryFn: async () => {
      const [list, mine] = await Promise.all([
        supabase
          .from('attendance_events')
          .select('id, employee_id, kind, server_time, distance_m, site_id, exception_reason, channel')
          .eq('result', 'pending_exception')
          .order('server_time'),
        supabase.rpc('decidable_exceptions'),
      ])
      if (list.error) throw list.error
      if (mine.error) throw mine.error
      const rows = (list.data ?? []) as ExceptionRow[]
      return { rows, decidable: new Set(mine.data ?? []), people: await peopleOf(rows.map((r) => r.employee_id)) }
    },
  })
}

/** Approve / reject a regularization or an out-of-zone exception (server checks the approver). */
export function useDecide(kind: 'regularization' | 'exception') {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, approve, note }: { id: string; approve: boolean; note: string }) => {
      const { error } =
        kind === 'regularization'
          ? await supabase.rpc('decide_regularization', { p_request: id, p_approve: approve, p_note: note || null })
          : await supabase.rpc('decide_attendance_exception', { p_event: id, p_approve: approve, p_note: note || null })
      if (error) throw error
    },
    onSuccess: () => {
      const t = s.tenantId ?? ''
      void qc.invalidateQueries({
        queryKey: qk(t, kind === 'regularization' ? 'attendance-regularizations' : 'attendance-exceptions'),
      })
      void qc.invalidateQueries({ queryKey: qk(t, 'live-board') })
    },
  })
}
