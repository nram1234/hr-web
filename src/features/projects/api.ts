import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import type { QueueEntry } from './logic'

export interface ProjectRow {
  id: string
  name: string
  client_name: string | null
  status: string
  start_date: string | null
  end_date: string | null
  hours_budget: number | null
  manager_id: string | null
  manager_name_ar: string | null
  manager_name_en: string | null
  members: number
  logged_hours: number
  approved_hours: number
  submitted_hours: number
  month_hours: number
  health: string
}
export interface UtilRow {
  department_id: string
  name_ar: string
  name_en: string | null
  employees: number
  attendance_hours: number
  project_hours: number
  utilization_pct: number
}
export interface Member {
  id: string
  project_id: string
  employee_id: string
  role: string | null
  allocation_pct: number
  joined_on: string | null
  left_on: string | null
}
export interface Task {
  id: string
  project_id: string
  title: string
  assignee_id: string | null
  status: string
  due_date: string | null
}
export interface ProjectInput {
  name: string
  client_name: string | null
  manager_id: string | null
  start_date: string | null
  end_date: string | null
  hours_budget: number | null
  status: string
}

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))

/** project_summary (S7-1: HR/executive all, PM own, member own) for the month `YYYY-MM`. */
export function useProjectSummary(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'project-summary', month),
    queryFn: async (): Promise<ProjectRow[]> => {
      const { data, error } = await supabase.rpc('project_summary', { p_month: `${month}-01` })
      if (error) throw error
      return ((data ?? []) as ProjectRow[]).map((p) => ({
        ...p,
        hours_budget: p.hours_budget === null ? null : Number(p.hours_budget),
        members: num(p.members),
        logged_hours: num(p.logged_hours),
        approved_hours: num(p.approved_hours),
        submitted_hours: num(p.submitted_hours),
        month_hours: num(p.month_hours),
      }))
    },
  })
}

export function useUtilization(month: string, enabled = true) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'utilization', month),
    enabled,
    queryFn: async (): Promise<UtilRow[]> => {
      const { data, error } = await supabase.rpc('utilization_by_department', { p_month: `${month}-01` })
      if (error) throw error
      return ((data ?? []) as UtilRow[]).map((u) => ({
        ...u,
        attendance_hours: num(u.attendance_hours),
        project_hours: num(u.project_hours),
        utilization_pct: num(u.utilization_pct),
      }))
    },
  })
}

/** Submitted entries the caller may see (RLS: HR/executive all, PM own projects, manager direct reports). */
export function useTimesheetQueue() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'timesheet-queue'),
    queryFn: async (): Promise<QueueEntry[]> => {
      const { data, error } = await supabase
        .from('timesheet_entries')
        .select('id, employee_id, project_id, work_date, minutes, note, project:projects(name)')
        .eq('status', 'submitted')
        .order('work_date')
        .limit(1000)
      if (error) throw error
      type Raw = Omit<QueueEntry, 'project_name'> & { project: { name: string } | null }
      return ((data ?? []) as unknown as Raw[])
        .filter((e) => e.employee_id !== s.employeeId)
        .map(({ project, ...e }) => ({ ...e, project_name: project?.name ?? '' }))
    },
  })
}

export function useDecideTimesheets() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, approve, note }: { ids: string[]; approve: boolean; note?: string }) => {
      const { data, error } = await supabase.rpc('decide_timesheets', {
        p_entries: ids,
        p_approve: approve,
        p_note: note || null,
      })
      if (error) throw error
      const r = (data ?? {}) as { decided?: string[]; skipped?: string[] }
      return { decided: r.decided ?? [], skipped: r.skipped ?? [] }
    },
    onSuccess: () => {
      const t = s.tenantId ?? ''
      void qc.invalidateQueries({ queryKey: qk(t, 'timesheet-queue') })
      void qc.invalidateQueries({ queryKey: qk(t, 'project-summary') })
      void qc.invalidateQueries({ queryKey: qk(t, 'my-timesheet') })
    },
  })
}

export function useProjectDetail(id: string | null) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'project-detail', id),
    enabled: !!id,
    queryFn: async () => {
      const [m, t] = await Promise.all([
        supabase
          .from('project_members')
          .select('id, project_id, employee_id, role, allocation_pct, joined_on, left_on')
          .eq('project_id', id!)
          .order('joined_on'),
        supabase
          .from('tasks')
          .select('id, project_id, title, assignee_id, status, due_date')
          .eq('project_id', id!)
          .order('created_at'),
      ])
      if (m.error) throw m.error
      if (t.error) throw t.error
      return { members: (m.data ?? []) as Member[], tasks: (t.data ?? []) as Task[] }
    },
  })
}

function useInvalidateProjects() {
  const s = useSession()
  const qc = useQueryClient()
  return (id?: string | null) => {
    const t = s.tenantId ?? ''
    void qc.invalidateQueries({ queryKey: qk(t, 'project-summary') })
    if (id) void qc.invalidateQueries({ queryKey: qk(t, 'project-detail', id) })
  }
}

export function useSaveProject() {
  const s = useSession()
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: ProjectInput }) => {
      if (id) {
        const { error } = await supabase.from('projects').update(input).eq('id', id)
        if (error) throw error
        return id
      }
      const { data, error } = await supabase
        .from('projects')
        .insert({ ...input, tenant_id: s.tenantId! })
        .select('id')
        .single()
      if (error) throw error
      return (data as { id: string }).id
    },
    onSuccess: (id) => invalidate(id),
  })
}

export function useMemberMutations(projectId: string) {
  const s = useSession()
  const invalidate = useInvalidateProjects()
  const done = () => invalidate(projectId)
  const add = useMutation({
    mutationFn: async (m: { employee_id: string; role: string | null; allocation_pct: number; joined_on: string }) => {
      const { error } = await supabase
        .from('project_members')
        .insert({ ...m, project_id: projectId, tenant_id: s.tenantId! })
      if (error) throw error
    },
    onSuccess: done,
  })
  const update = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string
      patch: Partial<Pick<Member, 'role' | 'allocation_pct' | 'left_on'>>
    }) => {
      const { error } = await supabase.from('project_members').update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('project_members').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  return { add, update, remove }
}

export function useTaskMutations(projectId: string) {
  const s = useSession()
  const invalidate = useInvalidateProjects()
  const done = () => invalidate(projectId)
  const add = useMutation({
    mutationFn: async (t: { title: string; assignee_id: string | null; due_date: string | null }) => {
      const { error } = await supabase.from('tasks').insert({ ...t, project_id: projectId, tenant_id: s.tenantId! })
      if (error) throw error
    },
    onSuccess: done,
  })
  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase
        .from('tasks')
        .update({ status, completed_at: status === 'done' ? new Date().toISOString() : null })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  return { add, setStatus }
}
