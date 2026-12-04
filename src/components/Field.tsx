import { useId, type ReactElement, cloneElement } from 'react'

/** Label + control + error/hint, wired for screen readers. */
export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string
  hint?: string
  children: ReactElement<Record<string, unknown>>
}) {
  const id = useId()
  const msgId = `${id}-msg`
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-tx2 text-[13px] font-medium">
        {label}
      </label>
      {cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error || hint ? msgId : undefined,
      })}
      {(error || hint) && (
        <p
          id={msgId}
          role={error ? 'alert' : undefined}
          className={error ? 'text-absent-tx text-[13px]' : 'text-tx3 text-[13px]'}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  )
}
