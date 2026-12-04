import { useEffect, useRef } from 'react'

const KEY = 'hr.lastActivity'
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

/** Calls onIdle after `ms` without input in any tab (last activity shared via localStorage; survives sleep). */
export function useIdleTimeout(enabled: boolean, ms: number, onIdle: () => void) {
  const cb = useRef(onIdle)
  useEffect(() => {
    cb.current = onIdle
  }, [onIdle])

  useEffect(() => {
    if (!enabled) return
    const touch = () => {
      try {
        localStorage.setItem(KEY, String(Date.now()))
      } catch {
        /* ignore */
      }
    }
    const last = () => Number(localStorage.getItem(KEY) ?? Date.now())
    touch()
    let throttle = 0
    const onActivity = () => {
      const now = Date.now()
      if (now - throttle > 5000) {
        throttle = now
        touch()
      }
    }
    const check = () => {
      if (Date.now() - last() >= ms) cb.current()
    }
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
