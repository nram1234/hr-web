import { cn } from '@/lib/utils'

/** On/off switch (role="switch"); label is the accessible name. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'rounded-pill relative inline-flex h-6 w-10.5 shrink-0 items-center transition-colors disabled:opacity-50',
        'focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
        checked ? 'bg-brand' : 'bg-bd2',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'bg-surface absolute top-0.5 size-5 rounded-full shadow-sm transition-[inset-inline-start]',
          checked ? 'start-5' : 'start-0.5',
        )}
      />
    </button>
  )
}

/** Label + switch on one row. */
export function SwitchRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span>{label}</span>
      <Switch label={label} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  )
}
