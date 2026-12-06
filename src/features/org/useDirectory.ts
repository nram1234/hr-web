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
