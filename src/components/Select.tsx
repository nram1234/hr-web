import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Native select styled to the tokens (accessible, RTL-safe). */
export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <span className="relative inline-flex">
      <select
        className={cn(
          'rounded-control border-bd bg-surface text-tx h-10.5 w-full appearance-none border ps-3 pe-9 text-sm',
          'focus-visible:border-brand focus-visible:outline-brand focus-visible:outline-2',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="text-tx3 pointer-events-none absolute inset-y-0 end-3 my-auto size-4" />
    </span>
  )
}

/** Segmented control (radiogroup). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="rounded-control bg-sunken flex p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-field text-tx2 h-8.5 px-3 text-sm whitespace-nowrap',
            value === o.value && 'bg-surface text-brand font-semibold',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
