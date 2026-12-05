import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatMonth } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'

/** "‹ ديسمبر 2026 ›" — month is `YYYY-MM`; `max` disables moving past it. */
export function MonthSwitcher({
  month,
  onChange,
  max,
}: {
  month: string
  onChange: (m: string) => void
  max?: string
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight
  return (
    <div className="rounded-control border-bd bg-surface flex items-center gap-1 border p-1">
      <button
        type="button"
        aria-label={t('webPrevMonth')}
        onClick={() => onChange(shiftMonth(month, -1))}
        className="rounded-field hover:bg-sunken grid size-9 place-items-center"
      >
        <Prev className="size-4" aria-hidden />
      </button>
      <span className="font-display min-w-32 text-center text-sm font-semibold" aria-live="polite">
        {formatMonth(month, lang)}
      </span>
      <button
        type="button"
        aria-label={t('webNextMonth')}
        disabled={max !== undefined && month >= max}
        onClick={() => onChange(shiftMonth(month, 1))}
        className="rounded-field hover:bg-sunken grid size-9 place-items-center disabled:opacity-40"
      >
        <Next className="size-4" aria-hidden />
      </button>
    </div>
  )
}

export function shiftMonth(m: string, by: number): string {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y!, mo! - 1 + by, 1)).toISOString().slice(0, 7)
}
