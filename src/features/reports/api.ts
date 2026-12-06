import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { REPORTS, type Filters, type ReportKey, type Row } from './defs'

/** Runs a report RPC (HR / company admin / executive; RLS + function guards on the server). */
export function useReport(key: ReportKey, f: Filters) {
  const s = useSession()
  const def = REPORTS[key]
  const args = def.args(f)
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'report', key, args),
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase.rpc(def.rpc as 'report_overtime', args as never)
      if (error) throw error
      return (data ?? []) as Row[]
    },
  })
}
