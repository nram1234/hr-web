import {
  formatDateLong,
  formatDateNumeric,
  formatDateShort,
  formatDuration,
  formatNumber,
  formatPercent,
  formatTime,
  formatTimeParts,
  localDateKey,
  monthParam,
} from './format'

const ARABIC_INDIC = /[٠-٩۰-۹]/

test('Arabic uses Western digits everywhere', () => {
  const at = new Date('2026-12-03T06:52:00Z') // 08:52 Cairo
  for (const s of [
    formatNumber(1234567, 'ar'),
    formatPercent(0.873, 'ar'),
    formatDateLong(at, 'ar'),
    formatDateShort(at, 'ar'),
    formatDateNumeric(at, 'ar'),
    formatTime(at, 'ar'),
  ]) {
    expect(s).not.toMatch(ARABIC_INDIC)
    expect(s).toMatch(/[0-9]/)
  }
  expect(formatNumber(1234567, 'ar')).toContain('1')
  expect(formatDateLong(at, 'ar')).toContain('ديسمبر')
  expect(formatDateLong(at, 'ar')).toContain('الخميس')
})

test('times are shown in the tenant timezone, not the browser', () => {
  const at = new Date('2026-12-03T06:52:00Z')
  expect(formatTime(at, 'en', 'Africa/Cairo')).toMatch(/^8:52\s?am$/i)
  expect(formatTime(at, 'en', 'Asia/Riyadh')).toMatch(/^9:52\s?am$/i)
  expect(formatTime(at, 'ar', 'Africa/Cairo')).toMatch(/^8:52/)
})

test('local date key respects the tenant day boundary', () => {
  const lateNightUtc = new Date('2026-12-03T22:30:00Z') // 00:30 on 4 Dec in Cairo
  expect(localDateKey(lateNightUtc, 'Africa/Cairo')).toBe('2026-12-04')
  expect(localDateKey(lateNightUtc, 'UTC')).toBe('2026-12-03')
})

test('work_date strings are calendar dates (no timezone shift)', () => {
  expect(formatDateNumeric('2026-12-03', 'en', 'Pacific/Kiritimati')).toBe('03/12/2026')
  expect(formatDateNumeric('2026-12-03', 'en', 'Pacific/Pago_Pago')).toBe('03/12/2026')
})

test('durations are h:mm', () => {
  expect(formatDuration(485)).toBe('8:05')
  expect(formatDuration(0)).toBe('0:00')
  expect(formatDuration(59.6)).toBe('1:00')
  expect(formatDuration(-15)).toBe('-0:15')
})

test('English percent and numbers', () => {
  expect(formatPercent(0.873, 'en')).toBe('87%')
  expect(formatNumber(1234.5, 'en')).toBe('1,234.5')
})

test('time parts keep digits apart from the period word', () => {
  const at = new Date('2026-12-03T06:52:00Z')
  expect(formatTimeParts(at, 'ar')).toEqual({ time: '8:52', period: 'ص' })
  expect(formatTimeParts(new Date('2026-12-03T15:05:09Z'), 'ar', 'Africa/Cairo', true)).toEqual({
    time: '5:05:09',
    period: 'م',
  })
  expect(formatTimeParts(at, 'en').time).toBe('8:52')
})

import { zonedToIso, zonedTimeInput, formatMonth } from './format'
test('tenant wall time → instant and back', () => {
  expect(zonedToIso('2026-12-03', '08:30', 'Africa/Cairo')).toBe('2026-12-03T06:30:00.000Z')
  expect(zonedToIso('2026-12-03', '08:30', 'Asia/Riyadh')).toBe('2026-12-03T05:30:00.000Z')
  expect(zonedTimeInput('2026-12-03T06:30:00Z', 'Africa/Cairo')).toBe('08:30')
  expect(formatMonth('2026-12', 'ar')).toContain('ديسمبر')
  expect(formatMonth('2026-12', 'en')).toBe('December 2026')
})

test('monthParam: only a real month up to the maximum; anything else is the current month', () => {
  expect(monthParam('2026-11', '2026-12')).toBe('2026-11')
  for (const bad of [null, '', '2025-13', '2025-00', '2027-01', '0000-01', 'abc', '2026-1', '2026-11-05'])
    expect(monthParam(bad, '2026-12'), String(bad)).toBe('2026-12')
})
