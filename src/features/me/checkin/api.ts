import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { useMe } from '@/features/session/useMe'
import { qk } from '@/lib/queryClient'
import { localDateKey } from '@/lib/format'
import { browserLabel } from '@/lib/geolocation'
import { dayMode, workWeek, type DayMode, type Site, type TodayEvent } from './logic'

export interface CheckInContext {
  workType: string | null
  mode: DayMode
  shift: {
    nameAr: string
    nameEn: string | null
    start: string | null
    end: string | null
    required: number | null
    flexible: boolean
  } | null
  sites: Site[]
  today: string
  todayEvents: TodayEvent[]
  week: { date: string; status: string | null; firstIn: string | null; lastOut: string | null; worked: number }[]
}

type SiteRow = {
  id: string | null
  name_ar: string | null
  name_en: string | null
  lat: number | null
  lng: number | null
  radius_m: number | null
  accuracy_limit_m: number | null
  out_of_zone_policy: string | null
  active: boolean | null
}
const toSite = (r: SiteRow): Site | null =>
  r.id && r.lat !== null && r.lng !== null && r.active !== false
    ? {
        id: r.id,
        nameAr: r.name_ar ?? '',
        nameEn: r.name_en,
        lat: r.lat,
        lng: r.lng,
        radius: r.radius_m ?? 100,
        accuracyLimit: r.accuracy_limit_m,
        policy: r.out_of_zone_policy,
      }
    : null
const SITE_COLS = 'id, name_ar, name_en, lat, lng, radius_m, accuracy_limit_m, out_of_zone_policy, active'

/** Everything the /me page shows: shift, today's mode + sites, today's events, this week's days. */
export function useCheckInContext(serverNow: Date | null) {
  const session = useSession()
  const me = useMe().data
  const tz = me?.tenant?.timezone ?? 'Africa/Cairo'
  const today = serverNow ? localDateKey(serverNow, tz) : null
  return useQuery({
    queryKey: qk(session.tenantId ?? '', 'checkin', session.employeeId, today),
    enabled: !!session.employeeId && !!today && !!me?.tenant,
    refetchInterval: 60_000,
    queryFn: async (): Promise<CheckInContext> => {
      const empId = session.employeeId!
      const { data: emp, error: e1 } = await supabase
        .from('employees')
        .select(
          'work_type, hybrid_schedule, branch_id, shift:shifts(name_ar, name_en, start_time, end_time, required_minutes, flexible)',
        )
        .eq('id', empId)
        .single()
      if (e1) throw e1
      const e = emp as unknown as {
        work_type: string | null
        hybrid_schedule: Record<string, unknown> | null
        branch_id: string | null
        shift: {
          name_ar: string
          name_en: string | null
          start_time: string | null
          end_time: string | null
          required_minutes: number | null
          flexible: boolean
        } | null
      }
      const mode = dayMode(e.work_type, e.hybrid_schedule, today!)
      const week = workWeek(today!, me!.tenant!.weekendDays)

      const sitesP =
        mode === 'field'
          ? supabase
              .from('employee_sites')
              .select('site_id')
              .eq('employee_id', empId)
              .then(async (r) => {
                if (r.error) throw r.error
                const ids = (r.data ?? []).map((x) => x.site_id)
                if (!ids.length) return [] as SiteRow[]
                const s = await supabase.from('site_list').select(SITE_COLS).in('id', ids)
                if (s.error) throw s.error
                return (s.data ?? []) as SiteRow[]
              })
          : mode === 'office' && e.branch_id
            ? supabase
                .from('site_list')
                .select(SITE_COLS)
                .eq('branch_id', e.branch_id)
                .then((r) => {
                  if (r.error) throw r.error
                  return (r.data ?? []) as SiteRow[]
                })
            : Promise.resolve([] as SiteRow[])
      const eventsP = supabase
        .from('attendance_events')
        .select('kind, result, server_time')
        .eq('employee_id', empId)
        .eq('work_date', today!)
        .order('server_time')
      const daysP = supabase
        .from('attendance_days')
        .select('work_date, status, first_in, last_out, worked_minutes')
        .eq('employee_id', empId)
        .gte('work_date', week[0]!)
        .lte('work_date', week.at(-1)!)

      const [sites, events, days] = await Promise.all([sitesP, eventsP, daysP])
      if (events.error) throw events.error
      if (days.error) throw days.error
      const byDate = new Map((days.data ?? []).map((d) => [d.work_date, d]))
      return {
        workType: e.work_type,
        mode,
        shift: e.shift
          ? {
              nameAr: e.shift.name_ar,
              nameEn: e.shift.name_en,
              start: e.shift.start_time,
              end: e.shift.end_time,
              required: e.shift.required_minutes,
              flexible: e.shift.flexible,
            }
          : null,
        sites: sites.map(toSite).filter((s): s is Site => !!s),
        today: today!,
        todayEvents: (events.data ?? []) as TodayEvent[],
        week: week.map((date) => {
          const d = byDate.get(date)
          return {
            date,
            status: d?.status ?? null,
            firstIn: d?.first_in ?? null,
            lastOut: d?.last_out ?? null,
            worked: d?.worked_minutes ?? 0,
          }
        }),
      }
    },
  })
}

/** Server clock: offset from server_time() (midpoint of the round trip), ticking locally; re-synced every 5 min. */
export function useServerClock(): { now: Date | null; synced: boolean; error: unknown } {
  const [now, setNow] = useState<Date | null>(null)
  const [error, setError] = useState<unknown>(null)
  useEffect(() => {
    let alive = true
    let offset: number | null = null
    const sync = async () => {
      const t0 = Date.now()
      const { data, error: err } = await supabase.rpc('server_time')
      const t1 = Date.now()
      if (!alive) return
      if (err || !data) {
        setError(err ?? new Error('no server time'))
        return
      }
      setError(null)
      offset = new Date(data).getTime() - (t0 + t1) / 2
      setNow(new Date(Date.now() + offset))
    }
    void sync()
    const resync = window.setInterval(() => void sync(), 5 * 60_000)
    const tick = window.setInterval(() => {
      if (offset !== null) setNow(new Date(Date.now() + offset))
    }, 1000)
    return () => {
      alive = false
      window.clearInterval(resync)
      window.clearInterval(tick)
    }
  }, [])
  return { now, synced: now !== null, error }
}

export interface Receipt {
  event_id: string
  kind: 'in' | 'out'
  result: 'accepted' | 'pending_exception' | 'rejected'
  reject_reason: string | null
  server_time: string
  work_date: string
  distance_m: number | null
  accuracy_m: number | null
  site: { id: string; name_ar: string; name_en: string | null; radius_m: number } | null
  day: {
    status: string
    first_in: string | null
    last_out: string | null
    worked_minutes: number
    late_minutes: number
  } | null
}

export interface CheckInInput {
  kind: 'in' | 'out'
  lat: number
  lng: number
  accuracy: number
  idempotencyKey: string
  exceptionReason?: string
  siteId?: string
}

/** attendance_check with p_channel 'web' (the attendance-check Edge Function isn't deployed yet — S-04 — so the RPC is called directly). */
export function useCheckIn() {
  const qc = useQueryClient()
  const session = useSession()
  return useMutation({
    mutationFn: async (i: CheckInInput): Promise<Receipt> => {
      const { data, error } = await supabase.rpc('attendance_check', {
        p_kind: i.kind,
        p_lat: i.lat,
        p_lng: i.lng,
        p_accuracy: i.accuracy,
        p_is_mock: false,
        p_device_hash: null,
        p_idempotency_key: i.idempotencyKey,
        p_method: 'gps',
        p_platform: 'web',
        p_device_model: browserLabel(),
        p_channel: 'web',
        p_exception_reason: i.exceptionReason ?? null,
        p_site_id: i.siteId ?? null,
      })
      if (error) throw error
      return data as unknown as Receipt
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk(session.tenantId ?? '', 'checkin') }),
  })
}

/** One idempotency key per press: kept for retries of the same press, dropped after a definitive answer. */
export function useIdempotencyKey() {
  const ref = useRef<string | null>(null)
  return {
    get: () => (ref.current ??= crypto.randomUUID()),
    reset: () => {
      ref.current = null
    },
  }
}
