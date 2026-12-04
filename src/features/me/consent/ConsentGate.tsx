import type { ReactNode } from 'react'
import { LoadingBlock, ErrorState } from '@/components/States'
import { ConsentCard } from './ConsentCard'
import { useLocationConsent } from './useLocationConsent'

/** Renders children (anything that may read the location) only after the location consent exists. */
export function ConsentGate({ children }: { children: ReactNode }) {
  const c = useLocationConsent()
  if (c.loading) return <LoadingBlock rows={3} />
  if (c.error) return <ErrorState error={c.error} onRetry={() => void c.refetch()} />
  if (!c.consented)
    return <ConsentCard onAccept={() => c.accept.mutate()} busy={c.accept.isPending} error={c.accept.error} />
  return <>{children}</>
}
