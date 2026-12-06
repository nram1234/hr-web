import ar from './work.ar.json'
import en from './work.en.json'
import dashboardAr from './dashboard.ar.json'
import webAr from './ar.json'

const base = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '')

describe('work locales (Step 7)', () => {
  it('Arabic and English cover the same keys (plural forms may differ)', () => {
    const a = new Set(Object.keys(ar).map(base))
    const e = new Set(Object.keys(en).map(base))
    expect([...a].filter((k) => !e.has(k))).toEqual([])
    expect([...e].filter((k) => !a.has(k))).toEqual([])
  })
  it('does not silently override existing keys', () => {
    const existing = new Set([...Object.keys(dashboardAr), ...Object.keys(webAr)])
    expect(Object.keys(ar).filter((k) => existing.has(k))).toEqual([])
  })
  it('every plural key has an _other form', () => {
    for (const dict of [ar, en] as Record<string, string>[]) {
      const plural = Object.keys(dict).filter((k) => /_(one|two|few|many|zero)$/.test(k))
      for (const k of plural) expect(dict).toHaveProperty(`${base(k)}_other`)
    }
  })
})
