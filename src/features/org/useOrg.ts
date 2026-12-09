import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export interface Option {
  id: string
  name_ar: string
  name_en: string | null
  /** departments only; inactive ones stay in filters (history) but not in the hire form. */
  active?: boolean
}
/** Branches + departments for filters and forms (RLS: own tenant). */
export function useOrgFilters() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'org-filters'),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [b, d] = await Promise.all([
        supabase.from('branches').select('id, name_ar, name_en').order('name_ar'),
        supabase.from('departments').select('id, name_ar, name_en, active').order('name_ar'),
      ])
      if (b.error) throw b.error
      if (d.error) throw d.error
      return { branches: (b.data ?? []) as Option[], departments: (d.data ?? []) as Option[] }
    },
  })
}
