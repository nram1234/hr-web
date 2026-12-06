import type { Tone } from '@/components/StatusChip'

export type Health = 'ok' | 'risk' | 'over'
export const HEALTH: Record<Health, { tone: Tone; key: string }> = {
  ok: { tone: 'ok', key: 'prjHealthOk' },
  risk: { tone: 'late', key: 'prjHealthRisk' },
  over: { tone: 'absent', key: 'prjHealthOver' },
}
export const asHealth = (h: string | null | undefined): Health => (h === 'risk' || h === 'over' ? h : 'ok')

export const PROJECT_STATUSES = ['planned', 'active', 'on_hold', 'completed', 'cancelled'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

const DAY = 86_400_000
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`)
export const addDays = (d: string, n: number) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10)

/** Work week starts on Sunday (Sun–Thu work week, Fri/Sat weekend by default). */
export function weekStart(date: string): string {
  const dow = new Date(utc(date)).getUTCDay()
  return addDays(date, -dow)
}

/** Days from `today` to `due` (negative = overdue). */
export const daysUntil = (due: string, today: string) => Math.round((utc(due) - utc(today)) / DAY)

/** Budget bar width 0–100 (logged vs budget); null budget → null. */
export function budgetPct(logged: number, budget: number | null | undefined): number | null {
  if (!budget || budget <= 0) return null
  return Math.min(100, Math.round((logged / budget) * 100))
}

export interface QueueEntry {
  id: string
  employee_id: string
  project_id: string
  project_name: string
  work_date: string
  minutes: number
  note: string | null
}
export interface QueueGroup {
  key: string
  employee_id: string
  week: string
  minutes: number
  entries: QueueEntry[]
}

/** Submitted entries → one group per employee × week, oldest week first. */
export function groupQueue(entries: QueueEntry[]): QueueGroup[] {
  const map = new Map<string, QueueGroup>()
  for (const e of entries) {
    const week = weekStart(e.work_date)
    const key = `${e.employee_id}:${week}`
    let g = map.get(key)
    if (!g) map.set(key, (g = { key, employee_id: e.employee_id, week, minutes: 0, entries: [] }))
    g.minutes += e.minutes
    g.entries.push(e)
  }
  return [...map.values()]
    .map((g) => ({ ...g, entries: g.entries.sort((a, b) => a.work_date.localeCompare(b.work_date)) }))
    .sort((a, b) => a.week.localeCompare(b.week) || b.minutes - a.minutes)
}

/** Overall utilization = project hours / attendance hours across departments (0–100). */
export function overallUtilization(rows: { attendance_hours: number; project_hours: number }[]): number {
  const att = rows.reduce((s, r) => s + Number(r.attendance_hours), 0)
  const prj = rows.reduce((s, r) => s + Number(r.project_hours), 0)
  return att > 0 ? Math.min(100, Math.round((prj * 100) / att)) : 0
}

export const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10
