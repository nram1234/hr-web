import { useEffect, useRef } from 'react'

const KEY = 'hr.lastActivity'
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

/** Something the person just did (signing in counts): restarts the idle clock for every tab. */
export function touchActivity() {
  try {
    localStorage.setItem(KEY, String(Date.now()))
  } catch {
    /* ignore */
  }
}

/** Last activity is older than `ms` — also true for a browser that was closed meanwhile. Unknown = not idle. */
export function idleExpired(ms: number): boolean {
  try {
    const last = Number(localStorage.getItem(KEY))
    return last > 0 && Date.now() - last >= ms
  } catch {
    return false
  }
}

/** Calls onIdle after `ms` without input in any tab (last activity shared via localStorage; survives sleep). */
export function useIdleTimeout(enabled: boolean, ms: number, onIdle: () => void) {
  const cb = useRef(onIdle)
  useEffect(() => {
    cb.current = onIdle
  }, [onIdle])

  useEffect(() => {
    if (!enabled) return
    if (!localStorage.getItem(KEY)) touchActivity() // first run on this device
    let throttle = 0
    const onActivity = () => {
      if (idleExpired(ms)) return cb.current() // back after the limit (sleep): the first click doesn't revive it
      const now = Date.now()
      if (now - throttle > 5000) {
        throttle = now
        touchActivity()
      }
    }
    const check = () => {
      if (idleExpired(ms)) cb.current()
    }
    check() // opening the site isn't activity: the time it was closed counts
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, Math.min(60_000, ms))
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity))
      document.removeEventListener('visibilitychange', check)
      window.clearInterval(timer)
    }
  }, [enabled, ms])
}
