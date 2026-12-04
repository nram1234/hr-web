import { QueryClient } from '@tanstack/react-query'
import { isTransient } from '@/lib/errors'

/** Query keys are always prefixed with the tenant, so switching accounts never shows another tenant's cache. */
export function qk(tenantId: string, ...parts: unknown[]): readonly unknown[] {
  return ['t', tenantId, ...parts] as const
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => failureCount < 2 && isTransient(error),
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      },
      mutations: { retry: false },
    },
  })
}
