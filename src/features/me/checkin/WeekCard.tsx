import { useTranslation } from 'react-i18next'
import { formatDuration, formatTimeParts } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'

const TONE: Record<string, string> = {
  present: 'text-mint',
  late: 'text-gold',
  remote: 'text-sidebar-soft',
  field: 'text-sidebar-soft',
  absent: 'text-coral',
  leave: 'text-sidebar-soft',
  half_day: 'text-sidebar-soft',
  holiday: 'text-sidebar-muted',
}
const LABEL: Record<string, string> = {
  present: 'webWeekOnTime',
  late: 'statusLate',
  remote: 'statusRemote',
  field: 'statusField',
  absent: 'statusAbsent',
  leave: 'statusLeave',
  half_day: 'statusHalfDay',
  holiday: 'statusHoliday',
}

/** Navy "الأسبوع ده" card (hero surface: navy in both themes). */
export function WeekCard({
  days,
  targetMinutes,
  timeZone,
  today,
}: {
  days: { date: string; status: string | null; firstIn: string | null; worked: number }[]
  targetMinutes: number
  timeZone: string
  today: string
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const total = days.reduce((s, d) => s + d.worked, 0)
  const wd = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', timeZone: 'UTC' })
  return (
    <section
      aria-labelledby="week-title"
      className="rounded-card-lg bg-navy text-on-sidebar flex flex-col gap-3.5 px-5.5 py-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="week-title" className="text-[17px] font-semibold">
          {t('webWeekTitle')}
        </h2>
        <span className="text-sidebar-muted text-[13px]">
          <b className="num text-on-sidebar text-[15px]">{formatDuration(total)}</b>{' '}
          {t('webWeekOf', { n: Math.round(targetMinutes / 60) })}
        </span>
      </div>
      <ul className="flex flex-col">
        {days.map((d) => {
          const tp = d.firstIn ? formatTimeParts(d.firstIn, lang, timeZone) : null
          const late = d.status === 'late'
          return (
            <li
              key={d.date}
              className="border-sidebar-divider grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b py-1.5 last:border-0"
            >
              <span
                className={cn('text-sidebar-soft text-[13px]', d.date === today && 'text-on-sidebar font-semibold')}
              >
                {wd.format(new Date(`${d.date}T12:00:00Z`))}
              </span>
              <span className="text-coral text-[15px]">
                {tp ? <span className="num">{tp.time}</span> : <span className="text-sidebar-muted">—</span>}
              </span>
              <span
                className={cn('text-xs', d.status ? (TONE[d.status] ?? 'text-sidebar-muted') : 'text-sidebar-muted')}
              >
                {d.status ? `● ${t(LABEL[d.status] ?? 'commonEmpty')}${late ? '' : ''}` : d.date > today ? '' : '—'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
