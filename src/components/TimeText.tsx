import { formatTimeParts } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'

/** "8:52 ص" with the digits in Readex tabular LTR and the period word in the text direction. */
export function TimeText({
  value,
  timeZone,
  seconds,
}: {
  value: Date | string | number
  timeZone?: string
  seconds?: boolean
}) {
  const { lang } = usePreferences()
  const { time, period } = formatTimeParts(value, lang, timeZone, seconds)
  return (
    <time dateTime={new Date(value).toISOString()}>
      <span className="num">{time}</span>
      {period && ` ${period}`}
    </time>
  )
}
