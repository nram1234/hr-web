// Locale formatting. Always Western digits (ar-EG-u-nu-latn); dates/times in the tenant timezone, never the browser's.
import type { Lang } from '@/lib/preferences'

export const DEFAULT_TIMEZONE = 'Africa/Cairo'

export function intlLocale(lang: Lang): string {
  return lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
}

type DateInput = Date | string | number

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/

function toDate(d: DateInput): Date {
  if (d instanceof Date) return d
  if (typeof d === 'string' && CALENDAR_DATE.test(d)) return new Date(`${d}T00:00:00Z`)
  return new Date(d)
}

/** A bare yyyy-mm-dd (e.g. work_date) is a calendar date, not an instant: format it in UTC so no timezone shifts the day. */
function zoneFor(d: DateInput, timeZone: string): string {
  return typeof d === 'string' && CALENDAR_DATE.test(d) ? 'UTC' : timeZone
}

const cache = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>()
function dtf(lang: Lang, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `d|${lang}|${JSON.stringify(opts)}`
  let f = cache.get(key) as Intl.DateTimeFormat | undefined
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(intlLocale(lang), opts)))
  return f
}
function nf(lang: Lang, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `n|${lang}|${JSON.stringify(opts)}`
  let f = cache.get(key) as Intl.NumberFormat | undefined
  if (!f) cache.set(key, (f = new Intl.NumberFormat(intlLocale(lang), opts)))
  return f
}

export function formatNumber(n: number, lang: Lang, opts: Intl.NumberFormatOptions = {}): string {
  return nf(lang, opts).format(n)
}

/** 0.873 → "87%" */
export function formatPercent(ratio: number, lang: Lang, fractionDigits = 0): string {
  return nf(lang, { style: 'percent', maximumFractionDigits: fractionDigits }).format(ratio)
}

/** "الخميس، 3 ديسمبر 2026" · "Thursday, 3 December 2026" */
export function formatDateLong(d: DateInput, lang: Lang, timeZone = DEFAULT_TIMEZONE): string {
  return dtf(lang, {
    timeZone: zoneFor(d, timeZone),
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(toDate(d))
}

/** "3 ديسمبر" · "3 Dec" */
export function formatDateShort(d: DateInput, lang: Lang, timeZone = DEFAULT_TIMEZONE): string {
  return dtf(lang, { timeZone: zoneFor(d, timeZone), day: 'numeric', month: 'short' }).format(toDate(d))
}

/** "03/12/2026" */
export function formatDateNumeric(d: DateInput, lang: Lang, timeZone = DEFAULT_TIMEZONE): string {
  return dtf(lang, { timeZone: zoneFor(d, timeZone), day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    toDate(d),
  )
}

/** "8:52 ص" · "8:52 AM" (12-hour, like the designs) */
export function formatTime(d: DateInput, lang: Lang, timeZone = DEFAULT_TIMEZONE, seconds = false): string {
  return dtf(lang, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
    hour12: true,
  }).format(toDate(d))
}

/** Calendar date (yyyy-mm-dd) of an instant in the tenant timezone — compare with work_date. */
export function localDateKey(d: DateInput, timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zoneFor(d, timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(toDate(d))
}

/** Minutes → "h:mm" (485 → "8:05"; negative → "-0:15"). */
export function formatDuration(minutes: number): string {
  const sign = minutes < 0 ? '-' : ''
  const m = Math.abs(Math.round(minutes))
  return `${sign}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

/** Time split for display: digits go in a `.num` span (forced LTR), the period word stays in the text direction.
 *  ar → { time: "8:52", period: "ص" } · en → { time: "8:52", period: "am" } */
export function formatTimeParts(
  d: DateInput,
  lang: Lang,
  timeZone = DEFAULT_TIMEZONE,
  seconds = false,
): { time: string; period: string } {
  const parts = dtf(lang, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
    hour12: true,
  }).formatToParts(toDate(d))
  const period = parts.find((p) => p.type === 'dayPeriod')?.value ?? ''
  const time = parts
    .filter((p) => p.type !== 'dayPeriod')
    .map((p) => p.value)
    .join('')
    .trim()
  return { time, period }
}

/** Offset (ms) of a timezone at an instant: local wall time − UTC. */
function tzOffsetMs(at: number, timeZone: string): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at))
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value)
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - at
}

/** Wall-clock date + time in the tenant timezone → ISO instant (for requested_in / requested_out). */
export function zonedToIso(date: string, time: string, timeZone = DEFAULT_TIMEZONE): string {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const guess = Date.UTC(y!, mo! - 1, d!, h ?? 0, mi ?? 0)
  let at = guess - tzOffsetMs(guess, timeZone)
  at = guess - tzOffsetMs(at, timeZone) // second pass settles DST edges
  return new Date(at).toISOString()
}

/** "HH:MM" (24h) of an instant in the tenant timezone — for time inputs. */
export function zonedTimeInput(d: DateInput, timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    toDate(d),
  )
}

/** Month title "ديسمبر 2026" / "December 2026" for a yyyy-mm key. */
export function formatMonth(month: string, lang: Lang): string {
  return dtf(lang, { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00Z`))
}

/** `?month=` from the URL: a real yyyy-mm that isn't after `max`, else `max` (the current month). */
export function monthParam(raw: string | null, max: string): string {
  return raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) && raw >= '1970-01' && raw <= max ? raw : max
}
