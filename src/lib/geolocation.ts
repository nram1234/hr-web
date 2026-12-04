// One position read per button press (D20 privacy rule): getCurrentPosition only — never watchPosition, nothing in the background.

export type GeoFailure = 'denied' | 'unavailable' | 'timeout' | 'unsupported' | 'insecure'
export type GeoResult =
  { ok: true; lat: number; lng: number; accuracy: number; at: number } | { ok: false; reason: GeoFailure }

export const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }

export function getPositionOnce(
  geo: Geolocation | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined,
): Promise<GeoResult> {
  if (typeof window !== 'undefined' && window.isSecureContext === false)
    return Promise.resolve({ ok: false, reason: 'insecure' })
  if (!geo) return Promise.resolve({ ok: false, reason: 'unsupported' })
  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (p) =>
        resolve({
          ok: true,
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: p.coords.accuracy,
          at: p.timestamp,
        }),
      (e) => resolve({ ok: false, reason: e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable' }),
      GEO_OPTIONS,
    )
  })
}

export type PermissionStateX = 'granted' | 'denied' | 'prompt' | 'unknown'

/** Current browser permission without prompting (Permissions API; Safari < 16 → unknown). */
export async function locationPermission(): Promise<PermissionStateX> {
  try {
    if (!navigator.permissions?.query) return 'unknown'
    const s = await navigator.permissions.query({ name: 'geolocation' as PermissionName })
    return s.state
  } catch {
    return 'unknown'
  }
}

/** Browser + OS label for p_device_model, e.g. "Chrome · macOS". */
export function browserLabel(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser'
  const os = /iPhone|iPad|iPod/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X|Macintosh/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'OS'
  return `${browser} · ${os}`
}

/** Which help text to show when the permission is blocked. */
export function browserFamily(
  ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
): 'chrome' | 'safari' | 'firefox' | 'edge' | 'other' {
  const b = browserLabel(ua).split(' · ')[0]
  return b === 'Chrome' || b === 'Opera'
    ? 'chrome'
    : b === 'Safari'
      ? 'safari'
      : b === 'Firefox'
        ? 'firefox'
        : b === 'Edge'
          ? 'edge'
          : 'other'
}
