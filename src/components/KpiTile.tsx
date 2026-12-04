import type { ReactNode } from 'react'
import { Dot, type Tone } from '@/components/StatusChip'
import { cn } from '@/lib/utils'

export function KpiTile({
  label,
  value,
  sub,
  tone,
  className,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: Tone
  className?: string
}) {
  return (
    <div className={cn('rounded-card border-bd bg-surface flex flex-col gap-1.5 border p-4', className)}>
      <span className="text-tx2 flex items-center gap-2 text-[13px]">
        {tone && <Dot tone={tone} />}
        {label}
      </span>
      <b className="num text-tx text-[30px] leading-[38px] font-semibold">{value}</b>
      {sub && <span className="text-tx3 text-xs">{sub}</span>}
    </div>
  )
}
