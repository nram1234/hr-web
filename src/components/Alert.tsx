import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const tone = {
  error: 'bg-absent-bg text-absent-tx',
  success: 'bg-ok-bg text-ok-tx',
  info: 'bg-leave-bg text-leave-tx',
  warning: 'bg-late-bg text-late-tx',
} as const

export function Alert({
  kind = 'error',
  children,
  className,
}: {
  kind?: keyof typeof tone
  children: ReactNode
  className?: string
}) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn('rounded-control px-4 py-3 text-sm leading-relaxed', tone[kind], className)}
    >
      {children}
    </div>
  )
}
