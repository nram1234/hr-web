import { assess, dayMode, dayState, distanceM, greeting, shiftMinutes, workWeek, type Site } from './logic'

const hq: Site = {
  id: 'hq',
  nameAr: 'المقر',
  nameEn: 'HQ',
  lat: 30.0285,
  lng: 31.4913,
  radius: 100,
  accuracyLimit: null,
  policy: null,
}
const far: Site = { ...hq, id: 'far', lat: 30.1, lng: 31.3 }
const lat = (m: number) => 30.0285 + m / 111320
const limits = { tenantAccuracy: 50, webAccuracy: null, tenantPolicy: 'exception' as const }

test('day mode mirrors employee_day_mode (hybrid by weekday, default office)', () => {
  expect(dayMode('office', null, '2026-12-06')).toBe('office')
  expect(dayMode('remote', null, '2026-12-06')).toBe('remote')
  expect(dayMode('field', null, '2026-12-06')).toBe('field')
  expect(dayMode('hybrid', { sun: 'office', mon: 'remote' }, '2026-12-07')).toBe('remote') // Monday
  expect(dayMode('hybrid', { sun: 'office', mon: 'remote' }, '2026-12-08')).toBe('office') // Tuesday, not set
})

test('distance ~ metres', () => {
  expect(Math.round(distanceM({ lat: lat(0), lng: 31.4913 }, { lat: lat(640), lng: 31.4913 }))).toBeGreaterThan(630)
  expect(Math.round(distanceM({ lat: lat(0), lng: 31.4913 }, { lat: lat(640), lng: 31.4913 }))).toBeLessThan(650)
})

test('assess: nearest site, inside/outside, accuracy limit precedence, policy', () => {
  const inside = assess({ lat: lat(40), lng: 31.4913, accuracy: 18 }, [far, hq], 'office', limits)
  expect(inside).toMatchObject({ inside: true, accuracyOk: true, accuracyLimit: 50, policy: 'exception' })
  expect(inside.site?.id).toBe('hq')
  expect(inside.distance).toBe(40)
  const out = assess({ lat: lat(640), lng: 31.4913, accuracy: 18 }, [{ ...hq, policy: 'reject' }], 'office', limits)
  expect(out).toMatchObject({ inside: false, policy: 'reject' })
  expect(
    assess({ lat: lat(10), lng: 31.4913, accuracy: 80 }, [{ ...hq, accuracyLimit: 100 }], 'office', limits).accuracyOk,
  ).toBe(true)
  expect(
    assess({ lat: lat(10), lng: 31.4913, accuracy: 120 }, [{ ...hq, accuracyLimit: 100 }], 'office', {
      ...limits,
      webAccuracy: 150,
    }).accuracyOk,
  ).toBe(true)
  expect(assess({ lat: lat(10), lng: 31.4913, accuracy: 1200 }, [hq], 'office', limits).accuracyOk).toBe(false)
  expect(assess({ lat: lat(10), lng: 31.4913, accuracy: 20 }, [], 'office', limits)).toMatchObject({
    inside: false,
    site: null,
  })
  expect(assess({ lat: lat(9000), lng: 31.4913, accuracy: 20 }, [hq], 'remote', limits)).toMatchObject({
    inside: null,
    site: null,
  })
})

test('work week skips the tenant weekend', () => {
  expect(workWeek('2026-12-03', [5, 6])).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'])
  expect(workWeek('2026-12-05', [5, 6])).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'])
  expect(workWeek('2026-12-06', [5, 6])[0]).toBe('2026-12-06')
  expect(workWeek('2026-12-07', [0])).toHaveLength(6)
})

test('shift minutes, incl. night shifts', () => {
  expect(shiftMinutes('09:00:00', '17:00:00', null)).toBe(480)
  expect(shiftMinutes('22:00:00', '06:00:00', null)).toBe(480)
  expect(shiftMinutes(null, null, 420)).toBe(420)
})

test('greeting by tenant-local hour', () => {
  expect(greeting(new Date('2026-12-03T06:00:00Z'), 'Africa/Cairo')).toBe('webGreetingMorning')
  expect(greeting(new Date('2026-12-03T12:00:00Z'), 'Africa/Cairo')).toBe('webGreetingEvening')
})

test('day state from today’s events', () => {
  expect(dayState([])).toEqual({ state: 'not_checked_in', lastIn: null })
  expect(dayState([{ kind: 'in', result: 'rejected', server_time: '1' }]).state).toBe('not_checked_in')
  expect(dayState([{ kind: 'in', result: 'accepted', server_time: '2026-12-03T06:40:00Z' }])).toEqual({
    state: 'checked_in',
    lastIn: '2026-12-03T06:40:00Z',
  })
  expect(dayState([{ kind: 'in', result: 'pending_exception', server_time: 'a' }]).state).toBe('checked_in')
  expect(
    dayState([
      { kind: 'out', result: 'accepted', server_time: '2026-12-03T15:00:00Z' },
      { kind: 'in', result: 'accepted', server_time: '2026-12-03T06:40:00Z' },
    ]).state,
  ).toBe('checked_out')
})
