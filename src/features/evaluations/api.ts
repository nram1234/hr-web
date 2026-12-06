import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import type { Json } from '@/lib/database.types'
import type { Group, Stage, Weights } from './logic'

export interface Cycle {
  id: string
  type: 'monthly' | 'annual' | 'project'
  name: string | null
  period_start: string
  period_end: string
  stage: Stage
  weights: Record<string, number>
  deadlines: { self?: string; manager?: string; calibration?: string }
  opened_at: string
  published_at: string | null
}
export interface Progress {
  cycle: Cycle
  participants: number
  self: { done: number; total: number }
  manager: { done: number; total: number }
  results: number
  source: 'results' | 'manager'
  average: number | null
  distribution: { range: string; count: number }[]
  managers: {
    manager_id: string
    name_ar: string
    name_en: string | null
    department_ar: string | null
    department_en: string | null
    team: number
    done: number
    average: number | null
    overdue: boolean
  }[]
}
export interface CyclePerson {
  employee_id: string
  full_name_ar: string
  full_name_en: string | null
  department_ar: string | null
  department_en: string | null
  manager_name_ar: string | null
  manager_name_en: string | null
  self_total: number | null
  manager_total: number | null
  final_total: number | null
  calibrated_from: number | null
  band: string | null
  published: boolean
}
export interface Criterion {
  id: string
  name_ar: string
  name_en: string | null
  criteria_group: Group
  weight: number
  kind: 'auto' | 'manual'
  sort_order: number
  active: boolean
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))

export function useCycles() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'eval-cycles'),
    queryFn: async (): Promise<Cycle[]> => {
      const { data, error } = await supabase
        .from('evaluation_cycles')
        .select('id, type, name, period_start, period_end, stage, weights, deadlines, opened_at, published_at')
        .order('period_start', { ascending: false })
        .limit(50)
      if (error) throw error
      return (data ?? []) as unknown as Cycle[]
    },
  })
}

export function useCycleProgress(id: string | null) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'eval-progress', id),
    enabled: !!id,
    queryFn: async (): Promise<Progress> => {
      const { data, error } = await supabase.rpc('evaluation_cycle_progress', { p_cycle: id! })
      if (error) throw error
      return data as unknown as Progress
    },
  })
}

export function useCyclePeople(id: string | null, enabled = true) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'eval-people', id),
    enabled: !!id && enabled,
    queryFn: async (): Promise<CyclePerson[]> => {
      const { data, error } = await supabase.rpc('evaluation_cycle_people', { p_cycle: id! })
      if (error) throw error
      return ((data ?? []) as CyclePerson[]).map((p) => ({
        ...p,
        self_total: n(p.self_total),
        manager_total: n(p.manager_total),
        final_total: n(p.final_total),
        calibrated_from: n(p.calibrated_from),
      }))
    },
  })
}

export function useCriteria() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'eval-criteria'),
    queryFn: async (): Promise<Criterion[]> => {
      const { data, error } = await supabase
        .from('evaluation_criteria')
        .select('id, name_ar, name_en, criteria_group, weight, kind, sort_order, active')
        .order('sort_order')
      if (error) throw error
      return ((data ?? []) as Criterion[]).map((c) => ({ ...c, weight: Number(c.weight) }))
    },
  })
}

function useInvalidate() {
  const s = useSession()
  const qc = useQueryClient()
  return () => {
    const t = s.tenantId ?? ''
    for (const k of ['eval-cycles', 'eval-progress', 'eval-people', 'eval-criteria', 'me'])
      void qc.invalidateQueries({ queryKey: qk(t, k) })
  }
}

export interface OpenCycleInput {
  type: 'monthly' | 'annual'
  start: string
  end: string
  name: string | null
  deadlines: { self?: string; manager?: string; calibration?: string }
}

export function useCycleActions() {
  const invalidate = useInvalidate()
  const opt = { onSuccess: invalidate }
  const open = useMutation({
    mutationFn: async (i: OpenCycleInput) => {
      const { data, error } = await supabase.rpc('open_evaluation_cycle', {
        p_type: i.type,
        p_period_start: i.start,
        p_period_end: i.end,
        p_name: i.name ?? undefined,
        p_deadlines: i.deadlines as Json,
      })
      if (error) throw error
      return data as { cycle_id: string; self_forms: number; manager_forms: number }
    },
    ...opt,
  })
  const advance = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('advance_evaluation_cycle', { p_cycle: id })
      if (error) throw error
      return data as Stage
    },
    ...opt,
  })
  const publish = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('publish_evaluation_cycle', { p_cycle: id })
      if (error) throw error
      return Number(data)
    },
    ...opt,
  })
  const calibrate = useMutation({
    mutationFn: async (v: { cycle: string; employee: string; total: number; note: string }) => {
      const { error } = await supabase.rpc('calibrate_result', {
        p_cycle: v.cycle,
        p_employee: v.employee,
        p_final_total: v.total,
        p_note: v.note || undefined,
      })
      if (error) throw error
    },
    ...opt,
  })
  const remind = useMutation({
    mutationFn: async (v: { cycle: string; manager?: string }) => {
      const { data, error } = await supabase.rpc('remind_evaluators', { p_cycle: v.cycle, p_manager: v.manager })
      if (error) throw error
      return Number(data)
    },
  })
  return { open, advance, publish, calibrate, remind }
}

/** Formula weights live in tenants.settings.evaluation_weights (company admin); new cycles snapshot them. */
export function useSaveFormula() {
  const s = useSession()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ weights, criteria }: { weights: Weights; criteria: Criterion[] }) => {
      const cur = await supabase.from('tenants').select('settings').eq('id', s.tenantId!).single()
      if (cur.error) throw cur.error
      const settings = { ...((cur.data?.settings ?? {}) as Record<string, Json>), evaluation_weights: weights }
      const up = await supabase.from('tenants').update({ settings }).eq('id', s.tenantId!).select('id')
      if (up.error) throw up.error
      if (!up.data?.length) throw { code: '42501', message: 'not allowed' }
      for (const c of criteria) {
        const row = {
          name_ar: c.name_ar,
          name_en: c.name_en,
          criteria_group: c.criteria_group,
          weight: c.weight,
          kind: c.kind,
          sort_order: c.sort_order,
          active: c.active,
        }
        const r = c.id.startsWith('new-')
          ? await supabase.from('evaluation_criteria').insert({ ...row, tenant_id: s.tenantId! })
          : await supabase.from('evaluation_criteria').update(row).eq('id', c.id)
        if (r.error) throw r.error
      }
    },
    onSuccess: invalidate,
  })
}
