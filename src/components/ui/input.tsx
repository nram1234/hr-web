import * as React from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        'rounded-control border-bd bg-surface text-tx placeholder:text-tx3 h-13 w-full border px-4 text-[15px]',
        'focus-visible:border-brand aria-invalid:border-absent focus-visible:border-2 focus-visible:outline-none',
        'disabled:opacity-60',
        className,
      )}
      {...props}
    />
  )
}
