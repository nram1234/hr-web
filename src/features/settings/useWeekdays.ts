import { usePreferences } from '@/lib/preferences'

/** Weekday names, Saturday first (0 = Sunday … 6 = Saturday). */
export function useWeekdays(format: 'short' | 'long' = 'short') {
  const { lang } = usePreferences()
  const f = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: format, timeZone: 'UTC' })
  // 6 Dec 2026 is a Sunday
  return [6, 0, 1, 2, 3, 4, 5].map((d) => ({ d, name: f.format(new Date(Date.UTC(2026, 11, 6 + d, 12))) }))
}
