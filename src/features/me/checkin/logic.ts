// Pure helpers for the web check-in page. Display only — the server decides (attendance_check).

export type DayMode = 'office' | 'remote' | 'field'
const DOW_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** Mirrors public.employee_day_mode (migration 0016). `date` = yyyy-mm-dd in the tenant timezone. */
export function dayMode(
  workType: string | null | undefined,
  hybrid: Record<string, unknown> | null | undefined,
  date: string,
): DayMode {
  if (workType === 'remote') return 'remote'
  if (workType === 'field') return 'field'
  if (workType === 'hybrid') {
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
    const v = hybrid?.[DOW_KEYS[dow]!]
    return v === 'remote' || v === 'field' ? v : 'office'
  }
  return 'office'
}

/** Great-circle distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export interface Site {
  id: string
  nameAr: string
  nameEn: string | null
  lat: number
  lng: number
  radius: number
  accuracyLimit: number | null
  policy: string | null
}

export interface Limits {
  tenantAccuracy: number
  webAccuracy: number | null
  tenantPolicy: 'exception' | 'reject'
}

export interface Assessment {
  site: Site | null
  distance: number | null
  inside: boolean | null
  accuracyOk: boolean
  accuracyLimit: number
  policy: 'exception' | 'reject'
}

/** Nearest site, inside/outside its circle, accuracy against the web limit (web → site → tenant), out-of-zone policy. */
export function assess(
  pos: { lat: number; lng: number; accuracy: number },
  sites: Site[],
  mode: DayMode,
  limits: Limits,
): Assessment {
  let best: { site: Site; d: number } | null = null
  if (mode !== 'remote') {
    for (const s of sites) {
      const d = distanceM(pos, s)
      if (!best || d - s.radius < best.d - best.site.radius) best = { site: s, d }
    }
  }
  const accuracyLimit = limits.webAccuracy ?? best?.site.accuracyLimit ?? limits.tenantAccuracy
  const policy = (best?.site.policy ?? limits.tenantPolicy) === 'reject' ? 'reject' : 'exception'
  return {
    site: best?.site ?? null,
    distance: best ? Math.round(best.d) : null,
    inside: mode === 'remote' ? null : best ? best.d <= best.site.radius : false,
    accuracyOk: pos.accuracy <= accuracyLimit,
    accuracyLimit,
    policy,
  }
}

/** Work week containing `date` (starts the day after the tenant weekend), as yyyy-mm-dd strings, weekend excluded. */
export function workWeek(date: string, weekendDays: number[]): string[] {
  const d = new Date(`${date}T12:00:00Z`)
  const weekend = weekendDays.length ? weekendDays : [5, 6]
  const startDow = (Math.max(...weekend) + 1) % 7
  const back = (d.getUTCDay() - startDow + 7) % 7
  const start = new Date(d.getTime() - back * 86400000)
  const out: string[] = []
  for (let i = 0; i < 7; i++) {
    const x = new Date(start.getTime() + i * 86400000)
    if (!weekend.includes(x.getUTCDay())) out.push(x.toISOString().slice(0, 10))
  }
  return out
}

/** "HH:MM:SS" → minutes after midnight. */
export function timeToMinutes(t: string | null | undefined): number | null {
  if (!t) return null
  const [h, m] = t.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** Shift length in minutes (handles crossing midnight). */
export function shiftMinutes(start: string | null, end: string | null, required: number | null): number {
  const s = timeToMinutes(start)
  const e = timeToMinutes(end)
  if (s === null || e === null) return required ?? 480
  return e > s ? e - s : e + 1440 - s
}

/** Local minutes after midnight for an instant in a timezone. */
export function localMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at)
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return h * 60 + m
}

export type Greeting = 'webGreetingMorning' | 'webGreetingEvening'
export function greeting(at: Date, timeZone: string): Greeting {
  return localMinutes(at, timeZone) < 12 * 60 ? 'webGreetingMorning' : 'webGreetingEvening'
}

export interface TodayEvent {
  kind: 'in' | 'out'
  result: string
  server_time: string
}

/** Where the person is in the day: next action + last check-in time. Pending exceptions count (the manager decides later). */
export function dayState(events: TodayEvent[]): {
  state: 'not_checked_in' | 'checked_in' | 'checked_out'
  lastIn: string | null
} {
  const valid = events
    .filter((e) => e.result === 'accepted' || e.result === 'pending_exception')
    .sort((a, b) => a.server_time.localeCompare(b.server_time))
  const last = valid.at(-1)
  const lastIn = [...valid].reverse().find((e) => e.kind === 'in')?.server_time ?? null
  if (!last) return { state: 'not_checked_in', lastIn: null }
  return { state: last.kind === 'in' ? 'checked_in' : 'checked_out', lastIn }
}
