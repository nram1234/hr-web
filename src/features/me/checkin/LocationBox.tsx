import type { ReactNode } from 'react'
import { Dot, type Tone } from '@/components/StatusChip'
import { cn } from '@/lib/utils'

const BG: Record<Tone, string> = {
  ok: 'bg-ok-bg text-ok-tx',
  late: 'bg-late-bg text-late-tx',
  absent: 'bg-absent-bg text-absent-tx',
  leave: 'bg-leave-bg text-leave-tx',
  remote: 'bg-remote-bg text-remote-tx',
  field: 'bg-field-bg text-field-tx',
  holiday: 'bg-holiday-bg text-holiday-tx',
  brand: 'bg-tint text-brand',
}

/** The result box under the clock (dot + title + details + optional action). */
export function LocationBox({
  tone,
  title,
  children,
  action,
}: {
  tone: Tone
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col gap-2.5 rounded-[14px] px-4 py-3.5', BG[tone])}>
      <b className="flex items-center gap-2 text-[15px]">
        <Dot tone={tone} className="size-2.5" />
        {title}
      </b>
      {children && <div className="text-[13px] leading-relaxed">{children}</div>}
      {action}
    </div>
  )
}
