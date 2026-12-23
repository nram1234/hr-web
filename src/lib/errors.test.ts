import fs from 'node:fs'
import path from 'node:path'
import {
  allErrorKeys,
  isTransient,
  leaveErrorKey,
  rejectReasonKey,
  REJECT_REASONS,
  LEAVE_ERRORS,
  toAppError,
} from './errors'
import { resources } from '@/app/i18n'
import { hrappDir } from '../../scripts/hrapp.mjs'

// Contract checks against the backend repo (hrapp). Skipped — with a notice — when hrapp isn't next to this repo.
const hrapp = hrappDir()
const api = hrapp ? fs.readFileSync(path.join(hrapp, 'docs/BACKEND_API.md'), 'utf8') : ''
const contract = hrapp ? test : test.skip
if (!hrapp) console.warn('errors.test: hrapp not found (set HRAPP_DIR) — backend contract checks skipped')

contract('every reject_reason documented in BACKEND_API is mapped', () => {
  const line = api.match(/`reject_reason` values: ([^\n]+)/)?.[1] ?? ''
  const documented = line
    .replace(/[`.]/g, '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean)
  expect(documented.length).toBeGreaterThan(10)
  expect([...REJECT_REASONS].sort()).toEqual([...documented].sort())
  for (const r of documented) expect(rejectReasonKey(r)).not.toBe('rejectUnknown')
})

contract('every leave preview error documented in BACKEND_API is mapped', () => {
  const line = api.match(/`errors`: `([^\n]+)`\./)?.[1] ?? ''
  const documented = line.split(',').map((s: string) => s.trim())
  for (const e of documented) expect(LEAVE_ERRORS).toContain(e as (typeof LEAVE_ERRORS)[number])
  expect(leaveErrorKey('attachment_required')).toBe('leaveErrAttachmentRequired')
  expect(leaveErrorKey('gender_not_allowed')).toBe('leaveErrGenderNotAllowed')
  // submit_leave_request raises the code as the message
  expect(toAppError({ code: '22023', message: 'gender_not_allowed' }).key).toBe('leaveErrGenderNotAllowed')
  expect(toAppError({ code: '22023', message: 'insufficient_balance' }).key).toBe('leaveErrInsufficientBalance')
})

contract('every message raised by a migration maps to specific copy', () => {
  const dir = path.join(hrapp!, 'supabase/migrations')
  const raised = new Set<string>()
  for (const f of fs.readdirSync(dir)) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/raise exception '([^']+)'/g)) {
      if (m[1] !== '%') raised.add(m[1]!)
    }
  }
  expect(raised.size).toBeGreaterThan(20)
  for (const msg of raised) {
    const sample = msg.replace(/%/g, '3')
    const e = toAppError({ code: '22023', message: sample })
    expect(e.key, msg).not.toBe('errUnexpected')
  }
})

test('every key the error map can return exists in ar and en', () => {
  for (const key of allErrorKeys()) {
    expect(resources.ar.translation, key).toHaveProperty([key])
    expect(resources.en.translation, key).toHaveProperty([key])
  }
})

test('ar and en web locales have the same keys', () => {
  expect(Object.keys(resources.ar.translation).sort()).toEqual(Object.keys(resources.en.translation).sort())
})

test('SQLSTATE and message mapping', () => {
  expect(toAppError({ code: '42501', message: 'not allowed' })).toMatchObject({
    kind: 'forbidden',
    key: 'errNotAllowed',
  })
  expect(toAppError({ code: '22023', message: 'too_many_attempts' })).toMatchObject({
    kind: 'rule',
    key: 'errTooManyAttempts',
    transient: false,
  })
  expect(toAppError({ code: '22023', message: 'import has 7 errors', details: '[]' })).toMatchObject({
    key: 'errImportHasErrors',
    params: { n: '7' },
    details: '[]',
  })
  expect(toAppError({ code: '23P01', message: 'conflicting key value violates exclusion constraint' })).toMatchObject({
    kind: 'conflict',
    key: 'errOverlap',
  })
  expect(toAppError({ code: '23505', message: 'duplicate key' }).key).toBe('errDuplicate')
  expect(toAppError({ code: 'PGRST301', message: 'JWT expired' }).key).toBe('errSessionExpired')
  expect(toAppError({ code: 'XX000', message: 'boom' })).toMatchObject({ key: 'errUnexpected', transient: false })
})

test('auth errors', () => {
  expect(
    toAppError({ name: 'AuthApiError', code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' })
      .key,
  ).toBe('authErrorInvalidCredentials')
  expect(toAppError({ name: 'AuthApiError', code: 'something_new', status: 400 }).key).toBe('authErrorGeneric')
})

test('transient vs permanent (drives Query retries)', () => {
  expect(isTransient(new TypeError('Failed to fetch'))).toBe(true)
  expect(toAppError(new TypeError('Failed to fetch')).key).toBe('errOffline')
  expect(isTransient({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(true)
  expect(isTransient({ status: 503, message: 'Service Unavailable' })).toBe(true)
  expect(isTransient({ code: '42501', message: 'not allowed' })).toBe(false)
  expect(isTransient({ code: '22023', message: 'insufficient_balance' })).toBe(false)
})

test('reject reason keys', () => {
  expect(rejectReasonKey('outside_zone')).toBe('rejectOutsideZone')
  expect(rejectReasonKey('offline_not_allowed_web')).toBe('rejectOfflineNotAllowedWeb')
  expect(rejectReasonKey('new_reason_from_future')).toBe('rejectUnknown')
})

test('data errors say what is wrong instead of blaming the connection', () => {
  const key = (code: string) => toAppError({ code, message: 'x' }).key
  expect(key('22003')).toBe('errNumberTooLarge')
  expect(key('22008')).toBe('errInvalidDate')
  expect(key('PGRST116')).toBe('errNotFound')
  expect(toAppError({ status: 500, message: 'boom' }).key).toBe('errUnexpected')
  for (const lang of ['ar', 'en'] as const)
    expect(resources[lang].translation.errUnexpected).not.toMatch(/اتأكد من الاتصال|check your connection/i)
})
