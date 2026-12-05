import type { Lang } from '@/lib/preferences'

/** "صباحي 9–5" / "Morning 9–5"; flexible shifts show the name only. */
export function shiftLabel(
  s: { name_ar: string; name_en: string | null; start_time: string; end_time: string; flexible: boolean },
  lang: Lang,
) {
  const name = lang === 'en' ? (s.name_en ?? s.name_ar) : s.name_ar
  if (s.flexible) return name
  const h = (t: string) => {
    const [hh, mm] = t.split(':').map(Number)
    const h12 = ((hh! + 11) % 12) + 1
    return mm ? `${h12}:${String(mm).padStart(2, '0')}` : String(h12)
  }
  return `${name} ${h(s.start_time)}–${h(s.end_time)}`
}
