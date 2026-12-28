import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

// departments: HR writes, everyone in the tenant reads (RLS departments_write / departments_select).
// No delete from the UI — employees and history reference departments; deactivate instead.

export interface DepartmentDraft {
  id: string | null
  name_ar: string
  name_en: string | null
  min_presence: number | null
  active: boolean
  employees?: number
}

export const newDepartment = (): DepartmentDraft => ({
  id: null,
  name_ar: '',
  name_en: null,
  min_presence: null,
  active: true,
})

/** i18n keys of the problems in a draft (empty = valid). */
export function departmentErrors(d: DepartmentDraft, others: DepartmentDraft[]): { name_ar?: string; min?: string } {
  const e: { name_ar?: string; min?: string } = {}
  const name = d.name_ar.trim()
  if (name.length < 2) e.name_ar = 'commonRequired'
  else if (others.some((o) => o.id !== d.id && o.name_ar.trim() === name)) e.name_ar = 'webDeptNameTaken'
  if (d.min_presence !== null && (!Number.isInteger(d.min_presence) || d.min_presence < 0)) e.min = 'errInvalidRequest'
  return e
}

export function departmentPayload(d: DepartmentDraft) {
  return {
    name_ar: d.name_ar.trim(),
    name_en: d.name_en?.trim() || null,
    min_presence: d.min_presence,
    active: d.active,
  }
}

const key = (tenant: string | null) => qk(tenant ?? '', 'departments-admin')

export function useDepartmentsAdmin() {
  const s = useSession()
  return useQuery({
    queryKey: key(s.tenantId),
    queryFn: async (): Promise<DepartmentDraft[]> => {
      const { data, error } = await supabase
        .from('departments')
        .select('id, name_ar, name_en, min_presence, active, employees!employees_tenant_id_department_id_fkey(count)')
        .in('employees.status', ['active', 'invited'])
        .order('active', { ascending: false })
        .order('name_ar')
      if (error) throw error
      return ((data ?? []) as unknown as (DepartmentDraft & { employees: { count: number }[] })[]).map((r) => ({
        ...r,
        employees: r.employees?.[0]?.count ?? 0,
      }))
    },
  })
}

export function useSaveDepartment() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (d: DepartmentDraft) => {
      const payload = departmentPayload(d)
      const { error } = d.id
        ? await supabase.from('departments').update(payload).eq('id', d.id)
        : await supabase.from('departments').insert({ ...payload, tenant_id: s.tenantId! })
      if (error) throw error
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: key(s.tenantId) })
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'org-filters') })
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', 'setup') })
    },
  })
}
