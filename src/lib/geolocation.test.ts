import { browserFamily, browserLabel, getPositionOnce, GEO_OPTIONS } from './geolocation'

function fakeGeo(outcome: { coords?: { latitude: number; longitude: number; accuracy: number }; code?: number }) {
  const watch = vi.fn()
  const getCurrentPosition = vi.fn((ok: PositionCallback, err: PositionErrorCallback, opts?: PositionOptions) => {
    expect(opts).toEqual(GEO_OPTIONS)
    if (outcome.coords) ok({ coords: outcome.coords, timestamp: 1 } as GeolocationPosition)
    else err({ code: outcome.code } as GeolocationPositionError)
  })
  return {
    geo: { getCurrentPosition, watchPosition: watch, clearWatch: vi.fn() } as unknown as Geolocation,
    getCurrentPosition,
    watch,
  }
}

test('granted → one read with high accuracy, 15 s timeout, no cache; never watches', async () => {
  const f = fakeGeo({ coords: { latitude: 30.03, longitude: 31.49, accuracy: 18 } })
  expect(await getPositionOnce(f.geo)).toEqual({ ok: true, lat: 30.03, lng: 31.49, accuracy: 18, at: 1 })
  expect(f.getCurrentPosition).toHaveBeenCalledTimes(1)
  expect(f.watch).not.toHaveBeenCalled()
})

test.each([
  [1, 'denied'],
  [2, 'unavailable'],
  [3, 'timeout'],
] as const)('error code %i → %s', async (code, reason) => {
  expect(await getPositionOnce(fakeGeo({ code }).geo)).toEqual({ ok: false, reason })
})

test('no geolocation API → unsupported', async () => {
  expect(await getPositionOnce(undefined)).toEqual({ ok: false, reason: 'unsupported' })
})

test('browser label for p_device_model', () => {
  const mac =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
  expect(browserLabel(mac)).toBe('Chrome · macOS')
  expect(browserLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131 Safari/537.36 Edg/131')).toBe(
    'Edge · Windows',
  )
  expect(
    browserLabel(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    ),
  ).toBe('Safari · iOS')
  expect(browserFamily('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('firefox')
})
