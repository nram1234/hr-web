import type { MyEntry, MyProject } from './api'

export const cellKey = (projectId: string, date: string) => `${projectId}|${date}`

/** A cell is typed in only when it holds at most one manual entry that is still a draft or was rejected. */
export function cellState(es: Pick<MyEntry, 'status'>[]): 'editable' | 'locked' {
  if (es.length === 0) return 'editable'
  if (es.length > 1) return 'locked'
  return es[0]!.status === 'draft' || es[0]!.status === 'rejected' ? 'editable' : 'locked'
}

/** Hours can be logged up to today, on the days the person is on the project (the server checks the same). */
export const canLog = (p: Pick<MyProject, 'joined_on' | 'left_on'>, date: string, today: string) =>
  date <= today && (!p.joined_on || date >= p.joined_on) && (!p.left_on || date <= p.left_on)

/** Hours typed in a cell → minutes (0..24h, quarter-hour granularity not enforced). null = invalid. */
export function parseHours(v: string): number | null {
  const s = v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.')
  if (s === '') return 0
  if (s.includes(':')) {
    const m = /^(\d{1,2}):([0-5]\d)$/.exec(s)
    if (!m) return null
    const mins = Number(m[1]) * 60 + Number(m[2])
    return mins <= 1440 ? mins : null
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const mins = Math.round(Number(s) * 60)
  return mins <= 1440 ? mins : null
}

/** Week badge: nothing yet, all draft, all submitted, all approved, any rejected, or a mix. */
export function weekStatus(es: Pick<MyEntry, 'status' | 'minutes'>[]): string {
  const real = es.filter((e) => e.minutes > 0)
  if (real.length === 0) return 'empty'
  if (real.some((e) => e.status === 'rejected')) return 'rejected'
  const set = new Set(real.map((e) => e.status))
  return set.size === 1 ? [...set][0]! : 'mixed'
}
