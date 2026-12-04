// Applies the theme preference to <html data-theme>; "system" follows prefers-color-scheme live.
import { getPreferences, subscribePreferences, type ThemePref } from '@/lib/preferences'

const media =
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function resolveTheme(pref: ThemePref, systemDark: boolean): 'light' | 'dark' {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
}

export function applyTheme() {
  const theme = resolveTheme(getPreferences().theme, media?.matches ?? false)
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
}

export function initTheme() {
  applyTheme()
  subscribePreferences(applyTheme)
  media?.addEventListener('change', applyTheme)
}
