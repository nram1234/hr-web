import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Inbox, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toAppError } from '@/lib/errors'
import { cn } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('rounded-control bg-sunken animate-pulse', className)} />
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('commonLoading')} className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11" />
      ))}
    </div>
  )
}

function StateBox({
  icon,
  title,
  body,
  action,
  className,
}: {
  icon: ReactNode
  title: string
  body?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}>
      <span className="bg-sunken text-tx2 grid size-12 place-items-center rounded-full" aria-hidden>
        {icon}
      </span>
      <b className="text-base font-semibold">{title}</b>
      {body && <p className="text-tx2 max-w-md text-sm leading-relaxed">{body}</p>}
      {action}
    </div>
  )
}

export function EmptyState({ title, body, action }: { title?: string; body?: ReactNode; action?: ReactNode }) {
  const { t } = useTranslation()
  return <StateBox icon={<Inbox className="size-6" />} title={title ?? t('commonEmpty')} body={body} action={action} />
}

export function ErrorState({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  const { t } = useTranslation()
  const e = error ? toAppError(error) : null
  if (e?.kind === 'forbidden') return <NoAccessState />
  return (
    <StateBox
      icon={<AlertTriangle className="size-6" />}
      title={t('commonErrorTitle')}
      body={e ? t(e.key, e.params ?? {}) : t('commonErrorBody')}
      action={
        onRetry && (
          <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            {t('commonRetry')}
          </Button>
        )
      }
    />
  )
}

export function NoAccessState() {
  const { t } = useTranslation()
  return <StateBox icon={<Lock className="size-6" />} title={t('commonNoAccessTitle')} body={t('commonNoAccessBody')} />
}

/** Renders loading / error / empty / content for a query. */
export function QueryState<T>({
  query,
  empty,
  children,
  isEmpty,
}: {
  query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown }
  empty?: ReactNode
  isEmpty?: (d: T) => boolean
  children: (data: T) => ReactNode
}) {
  if (query.isPending) return <LoadingBlock />
  if (query.error || query.data === undefined)
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState />}</>
  return <>{children(query.data)}</>
}
