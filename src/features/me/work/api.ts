import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { addDays } from '@/features/projects/logic'
import type { Cycle } from '@/features/evaluations/api'

export interface MyEntry {
  id: string
  project_id: string
  work_date: string
  minutes: number
  status: 'draft' | 'submitted' | 'approved' | 'rejected'
  review_note: string | null
}
export interface MyProject {
  id: string
  name: string
  client_name: string | null
  /** first and last day on the project; null = open */
  joined_on: string | null
  left_on: string | null
}

/** My projects (active membership overlapping the week) + my entries of the week. */
export function useMyWeek(week: string) {
  const s = useSession()
  const end = addDays(week, 6)
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'my-timesheet', week),
    queryFn: async () => {
      const [m, e] = await Promise.all([
        supabase
          .from('project_members')
          .select('project_id, joined_on, left_on, project:projects(id, name, client_name, status)')
          .eq('employee_id', s.employeeId!),
        supabase
          .from('timesheet_entries')
          .select('id, project_id, work_date, minutes, status, review_note')
          .eq('employee_id', s.employeeId!)
          .gte('work_date', week)
          .lte('work_date', end),
      ])
      if (m.error) throw m.error
      if (e.error) throw e.error
      type RawM = {
        project_id: string
        joined_on: string | null
        left_on: string | null
        project: { id: string; name: string; client_name: string | null; status: string } | null
      }
      const entries = (e.data ?? []) as MyEntry[]
      const withEntries = new Set(entries.map((x) => x.project_id))
      const projects = ((m.data ?? []) as unknown as RawM[])
        .filter(
          (r) =>
            r.project &&
            (withEntries.has(r.project_id) ||
              ((!r.joined_on || r.joined_on <= end) &&
                (!r.left_on || r.left_on >= week) &&
                ['active', 'planned', 'on_hold'].includes(r.project.status))),
        )
        .map((r) => ({ id: r.project!.id, name: r.project!.name, client_name: r.project!.client_name, joined_on: r.joined_on, left_on: r.left_on }))
        .sort((a, b) => a.name.localeCompare(b.name))
      return { projects, entries }
    },
  })
}

export interface CellChange {
  project_id: string
  work_date: string
  minutes: number
  existing: MyEntry | null
}

export function useSaveWeek(week: string) {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (changes: CellChange[]) => {
      // lower hours first: moving time between projects must not pass 24 h a day on the way
      const delta = (c: CellChange) => c.minutes - (c.existing?.minutes ?? 0)
      for (const c of [...changes].sort((a, b) => delta(a) - delta(b))) {
        if (c.existing) {
          const r =
            c.minutes === 0 && c.existing.status === 'draft'
              ? await supabase.from('timesheet_entries').delete().eq('id', c.existing.id)
              : await supabase.from('timesheet_entries').update({ minutes: c.minutes, status: 'draft' }).eq('id', c.existing.id)
          if (r.error) throw r.error
        } else if (c.minutes > 0) {
          const r = await supabase.from('timesheet_entries').insert({
            tenant_id: s.tenantId!,
            employee_id: s.employeeId!,
            project_id: c.project_id,
            work_date: c.work_date,
            minutes: c.minutes,
            source: 'manual',
            status: 'draft',
          })
          if (r.error) throw r.error
        }
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'my-timesheet', week) }),
  })
}

export function useSubmitWeek(week: string) {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('submit_timesheet_week', { p_week_start: week })
      if (error) throw error
      return Number(data)
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'my-timesheet', week) })
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'timesheet-queue') })
    },
  })
}

// ── evaluations ──────────────────────────────────────────────────────────────
export interface MyForm {
  id: string
  cycle_id: string
  employee_id: string
  kind: 'self' | 'manager' | 'peer' | 'calibration'
  scores: Record<string, number>
  auto_scores: Record<string, number>
  total: number | null
  notes: string | null
  development_plan: string | null
  status: 'draft' | 'submitted'
  cycle: Cycle | null
}
export interface MyResult {
  id: string
  cycle_id: string
  final_total: number
  band: string | null
  breakdown: Record<string, number>
  manager_note: string | null
  published_at: string
  cycle: Cycle | null
}

const CYCLE_COLS = 'id, type, name, period_start, period_end, stage, weights, deadlines, opened_at, published_at'

/** Forms I fill in (self + the team's manager forms) in cycles still open, plus my published results. */
export function useMyEvaluations() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'my-evaluations', s.employeeId),
    queryFn: async () => {
      const [f, r] = await Promise.all([
        supabase
          .from('evaluations')
          .select(`id, cycle_id, employee_id, kind, scores, auto_scores, total, notes, development_plan, status, cycle:evaluation_cycles(${CYCLE_COLS})`)
          .eq('evaluator_id', s.employeeId!),
        supabase
          .from('evaluation_results')
          .select(`id, cycle_id, final_total, band, breakdown, manager_note, published_at, cycle:evaluation_cycles(${CYCLE_COLS})`)
          .eq('employee_id', s.employeeId!)
          .not('published_at', 'is', null),
      ])
      if (f.error) throw f.error
      if (r.error) throw r.error
      const forms = ((f.data ?? []) as unknown as MyForm[])
        .filter((x) => x.cycle && ['self', 'manager'].includes(x.cycle.stage))
        .map((x) => ({ ...x, total: x.total === null ? null : Number(x.total) }))
      const results = ((r.data ?? []) as unknown as MyResult[])
        .map((x) => ({ ...x, final_total: Number(x.final_total) }))
        .sort((a, b) => (b.cycle?.period_start ?? '').localeCompare(a.cycle?.period_start ?? ''))
      return { forms, results }
    },
  })
}

export function useFormActions() {
  const s = useSession()
  const qc = useQueryClient()
  const done = () => {
    void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'my-evaluations') })
    void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'eval-progress') })
  }
  const saveDraft = useMutation({
    mutationFn: async (v: { id: string; scores: Record<string, number>; notes: string; plan: string }) => {
      const { error } = await supabase
        .from('evaluations')
        .update({ scores: v.scores, notes: v.notes || null, development_plan: v.plan || null })
        .eq('id', v.id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const submit = useMutation({
    mutationFn: async (v: { id: string; scores: Record<string, number>; notes: string; plan: string }) => {
      const { data, error } = await supabase.rpc('submit_evaluation', {
        p_evaluation: v.id,
        p_scores: v.scores,
        p_notes: v.notes || undefined,
        p_development_plan: v.plan || undefined,
      })
      if (error) throw error
      return data as { total: number | null }
    },
    onSuccess: done,
  })
  return { saveDraft, submit }
}
