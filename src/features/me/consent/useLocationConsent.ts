import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

/** Same text + version as the mobile LocationConsent screen; one consent per person per version (any platform). */
export const CONSENT_TEXT_VERSION = 'v1'
export const APP_VERSION = `web-${__APP_VERSION__}`

export function useLocationConsent() {
  const session = useSession()
  const qc = useQueryClient()
  const key = qk(session.tenantId ?? '', 'consent', session.employeeId, CONSENT_TEXT_VERSION)
  const query = useQuery({
    queryKey: key,
    enabled: !!session.employeeId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('location_consents')
        .select('id')
        .eq('employee_id', session.employeeId ?? '')
        .eq('text_version', CONSENT_TEXT_VERSION)
        .limit(1)
      if (error) throw error
      return (data ?? []).length > 0
    },
  })
  const accept = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('location_consents').insert({
        tenant_id: session.tenantId ?? '',
        employee_id: session.employeeId ?? '',
        text_version: CONSENT_TEXT_VERSION,
        platform: 'web',
        app_version: APP_VERSION,
      })
      if (error && error.code !== '23505') throw error // already accepted (e.g. on another tab) is fine
    },
    onSuccess: () => qc.setQueryData(key, true),
  })
  return { consented: query.data, loading: query.isPending, error: query.error, refetch: query.refetch, accept }
}
