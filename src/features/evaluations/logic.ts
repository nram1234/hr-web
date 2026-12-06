import type { TFunction } from 'i18next'
import { formatMonth } from '@/lib/format'
import type { Tone } from '@/components/StatusChip'

export const STAGES = ['open', 'self', 'manager', 'calibration', 'published', 'closed'] as const
export type Stage = (typeof STAGES)[number]
export const GROUPS = ['projects', 'kpis', 'discipline', 'behavior'] as const
export type Group = (typeof GROUPS)[number]
export type Weights = Record<Group, number>
export const DEFAULT_WEIGHTS: Weights = { projects: 40, kpis: 25, discipline: 20, behavior: 15 }

export function asWeights(v: unknown): Weights {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return Object.fromEntries(GROUPS.map((g) => [g, Number(o[g] ?? 0) || 0])) as Weights
}
export const weightsTotal = (w: Weights) => GROUPS.reduce((s, g) => s + (Number(w[g]) || 0), 0)

export type StepState = 'done' | 'current' | 'todo'
/** Stepper (5 steps of the design) from the cycle stage. */
export function stepStates(stage: Stage): StepState[] {
  // steps: 0 open, 1 self, 2 manager, 3 calibration, 4 publish
  const current = { open: 0, self: 1, manager: 2, calibration: 3, published: 5, closed: 5 }[stage]
  return [0, 1, 2, 3, 4].map((i) => (i < current ? 'done' : i === current ? 'current' : 'todo'))
}

/** The HR action that moves the cycle on from this stage. */
export function nextAction(stage: Stage): 'advance_manager' | 'advance_calibration' | 'publish' | 'close' | null {
  return (
    {
      open: null,
      self: 'advance_manager',
      manager: 'advance_calibration',
      calibration: 'publish',
      published: 'close',
      closed: null,
    } as const
  )[stage]
}

export const BAND: Record<string, { tone: Tone; key: string }> = {
  excellent: { tone: 'ok', key: 'evBand_excellent' },
  good: { tone: 'brand', key: 'evBand_good' },
  fair: { tone: 'late', key: 'evBand_fair' },
  needs_improvement: { tone: 'absent', key: 'evBand_needs_improvement' },
}
export function bandOf(total: number | null | undefined): string | null {
  if (total === null || total === undefined) return null
  return total >= 85 ? 'excellent' : total >= 70 ? 'good' : total >= 60 ? 'fair' : 'needs_improvement'
}

export const pct = (done: number, total: number) => (total > 0 ? Math.round((done * 100) / total) : 0)

/** Bar heights (px) for the distribution, tallest = max. */
export function barHeights(counts: number[], max = 146): number[] {
  const top = Math.max(1, ...counts)
  return counts.map((c) => (c === 0 ? 4 : Math.max(8, Math.round((c / top) * max))))
}

/** Monthly period from `YYYY-MM`; annual from the year. */
export function periodFor(type: 'monthly' | 'annual', value: string): { start: string; end: string } {
  if (type === 'annual') return { start: `${value}-01-01`, end: `${value}-12-31` }
  const [y, m] = value.split('-').map(Number)
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate()
  return { start: `${value}-01`, end: `${value}-${String(last).padStart(2, '0')}` }
}

/** "الدورة الشهرية · نوفمبر 2026" unless the cycle has a name. */
export function cycleTitle(
  c: { name: string | null; type: string; period_start: string },
  t: TFunction,
  lang: 'ar' | 'en',
): string {
  const period = c.type === 'annual' ? c.period_start.slice(0, 4) : formatMonth(c.period_start.slice(0, 7), lang)
  return c.name || `${t(`evCycleType_${c.type}`)} · ${period}`
}
