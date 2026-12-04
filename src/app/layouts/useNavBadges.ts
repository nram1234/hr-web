import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { canUseDashboard, isSuperAdmin } from '@/lib/auth'
import { qk } from '@/lib/queryClient'

/** Sidebar badges: active+invited employees, pending leave approvals (HR), active tenants (SA). */
export function useNavBadges() {
  const session = useSession()
  return useQuery({
    queryKey: qk(session.tenantId ?? 'platform', 'nav-badges'),
    enabled: isSuperAdmin(session) || canUseDashboard(session),
    staleTime: 60_000,
    queryFn: async (): Promise<Record<string, number>> => {
      if (isSuperAdmin(session)) {
        const { data, error } = await supabase.rpc('sa_list_tenants')
        if (error) throw error
        const kpis = (data as { kpis?: { active?: number } } | null)?.kpis
        return { tenants: kpis?.active ?? 0 }
      }
      const [emp, pending] = await Promise.all([
        supabase.from('employees').select('id', { count: 'exact', head: true }).in('status', ['active', 'invited']),
        supabase.rpc('pending_approvals'),
      ])
      if (emp.error) throw emp.error
      if (pending.error) throw pending.error
      const p = (pending.data ?? {}) as { leaves?: number | null; leaves_waiting_hr?: number | null }
      return { employees: emp.count ?? 0, leaves: (p.leaves ?? 0) + (p.leaves_waiting_hr ?? 0) }
    },
  })
}
