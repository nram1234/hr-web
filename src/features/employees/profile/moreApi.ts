import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export interface Assignment {
  project_id: string
  role: string | null
  joined_on: string | null
  left_on: string | null
  project: { name: string; status: string } | null
  minutes: number
  score: number | null
}
export function useProjects(id: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'profile-projects', id),
    queryFn: async (): Promise<Assignment[]> => {
      const [m, ts] = await Promise.all([
        supabase
          .from('project_members')
          .select('project_id, role, joined_on, left_on, project:projects(name, status)')
          .eq('employee_id', id),
        supabase.from('timesheet_entries').select('project_id, minutes').eq('employee_id', id),
      ])
      if (m.error) throw m.error
      if (ts.error) throw ts.error
      const mins = new Map<string, number>()
      for (const r of ts.data ?? []) mins.set(r.project_id, (mins.get(r.project_id) ?? 0) + (r.minutes ?? 0))
      return ((m.data ?? []) as unknown as Omit<Assignment, 'minutes' | 'score'>[]).map((a) => ({
        ...a,
        minutes: mins.get(a.project_id) ?? 0,
        score: null,
      }))
    },
  })
}

export interface EvalRow {
  final_total: number | null
  band: string | null
  breakdown: Record<string, number> | null
  manager_note: string | null
  published_at: string | null
  cycle: { name: string; period_start: string | null } | null
}
export function useEvaluations(id: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'profile-evals', id),
    queryFn: async (): Promise<EvalRow[]> => {
      const { data, error } = await supabase
        .from('evaluation_results')
        .select('final_total, band, breakdown, manager_note, published_at, cycle:evaluation_cycles(name, period_start)')
        .eq('employee_id', id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as EvalRow[]
    },
  })
}

export interface AuditRow {
  id: number
  action: string
  entity: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  at: string
  actor_user_id: string | null
}
export function useAudit(id: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'profile-audit', id),
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await supabase
        .from('audit_log')
        .select('id, action, entity, before, after, at, actor_user_id')
        .eq('entity_id', id)
        .order('at', { ascending: false })
        .limit(100)
      if (error) throw error
      return (data ?? []) as unknown as AuditRow[]
    },
  })
}

/** Fields that changed between before/after (audit diff). */
export function changedFields(a: AuditRow): string[] {
  if (!a.before || !a.after) return []
  const keys = new Set([...Object.keys(a.before), ...Object.keys(a.after)])
  return [...keys].filter(
    (k) => !['updated_at', 'created_at'].includes(k) && JSON.stringify(a.before![k]) !== JSON.stringify(a.after![k]),
  )
}

export function useResetDevice() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (employeeId: string) => {
      const { data, error } = await supabase.rpc('reset_device_binding', { p_employee: employeeId })
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '') }),
  })
}

export function useDecideDevice() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ device, approve, note }: { device: string; approve: boolean; note: string }) => {
      const { data, error } = await supabase.rpc('approve_device_change', {
        p_device: device,
        p_approve: approve,
        p_note: note || null,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '') }),
  })
}
