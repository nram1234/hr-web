// Persisted UI preferences (language, theme) as a tiny external store.
import { useSyncExternalStore } from 'react'

export type Lang = 'ar' | 'en'
export type ThemePref = 'system' | 'light' | 'dark'
export interface Preferences {
  lang: Lang
  theme: ThemePref
}

const KEY = 'hr.prefs'
const listeners = new Set<() => void>()

function read(): Preferences {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Preferences>
    return {
      lang: raw.lang === 'en' ? 'en' : 'ar',
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'system',
    }
  } catch {
    return { lang: 'ar', theme: 'system' }
  }
}

let current = read()

export function getPreferences(): Preferences {
  return current
}

export function setPreferences(patch: Partial<Preferences>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* private mode — keep in memory */
  }
  listeners.forEach((l) => l())
}

export function subscribePreferences(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribePreferences, getPreferences, getPreferences)
}

/** Test helper: reload from storage. */
export function resetPreferencesForTests() {
  current = read()
  listeners.forEach((l) => l())
}
