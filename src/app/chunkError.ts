const CHUNK =
  /dynamically imported module|importing a module script failed|error loading dynamically|unable to preload/i
const RELOADED_AT = 'hr.chunkReload'

/** The page's file is gone or unreachable: an old tab after a new deploy, or no connection. */
export const isChunkError = (e: unknown) => e instanceof Error && CHUNK.test(e.message)

/** One automatic reload per minute at most, so a file that is really missing can't loop. */
export function shouldAutoReload(e: unknown, now = Date.now()): boolean {
  if (!isChunkError(e) || navigator.onLine === false) return false
  try {
    if (now - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < 60_000) return false
    sessionStorage.setItem(RELOADED_AT, String(now))
    return true
  } catch {
    return false // no storage → can't guard against a loop
  }
}
