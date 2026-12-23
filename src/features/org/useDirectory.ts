import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export interface Person {
  id: string
  full_name_ar: string
  full_name_en: string | null
  job_title: string | null
  department_id: string | null
  manager_id: string | null
  status: string | null
}

/** Names of people the directory no longer lists (left / suspended), for records that still mention them. HR only (RLS). */
export function useFormerPeople(ids: string[]) {
  const s = useSession()
  const key = [...new Set(ids)].sort()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'former-people', key),
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('employees').select('id, full_name_ar, full_name_en').in('id', key)
      if (error) throw error
      return new Map((data ?? []).map((p) => [p.id, p]))
    },
  })
}

/** Everyone in the tenant (names, title, department, manager) for pickers and name lookups. */
export function useDirectory() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'directory'),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('employee_directory')
        .select('id, full_name_ar, full_name_en, job_title, department_id, manager_id, status')
        .order('full_name_ar')
      if (error) throw error
      const people = (data ?? []) as Person[]
      return { people, byId: new Map(people.map((p) => [p.id, p])) }
    },
  })
}
