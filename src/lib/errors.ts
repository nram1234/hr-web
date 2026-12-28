// Every backend failure → one i18n key (+ params). Copy lives in src/locales/{ar,en}.json.
// Sources: BACKEND_API.md "Errors" (SQLSTATE + messages), attendance_check reject_reason, leave preview errors, Supabase Auth.

export const REJECT_REASONS = [
  'device_not_bound',
  'mock_location',
  'location_required',
  'gps_too_weak',
  'outside_zone',
  'no_site_assigned',
  'already_checked_in',
  'no_check_in',
  'offline_too_old',
  'invalid_offline_time',
  'exception_rejected',
  'web_disabled',
  'offline_not_allowed_web',
] as const
export type RejectReason = (typeof REJECT_REASONS)[number]

const camel = (s: string) => s.replace(/[_\s]+([a-z])/g, (_, c: string) => c.toUpperCase())
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** attendance_check reject_reason → key, e.g. outside_zone → rejectOutsideZone */
export function rejectReasonKey(reason: string): string {
  return (REJECT_REASONS as readonly string[]).includes(reason) ? `reject${cap(camel(reason))}` : 'rejectUnknown'
}

/** Leave preview / submit errors (BACKEND_API: preview_leave `errors`). */
export const LEAVE_ERRORS = [
  'no_working_days',
  'half_day_not_allowed',
  'max_days_exceeded',
  'no_balance',
  'insufficient_balance',
  'overlaps_existing',
  'attachment_required',
  'gender_not_allowed',
  'reserved_next_year',
  'date_in_past',
  'too_far',
  'too_long',
  'attachment_not_found',
] as const
export function leaveErrorKey(code: string): string {
  return (LEAVE_ERRORS as readonly string[]).includes(code) ? `leaveErr${cap(camel(code))}` : 'errInvalidRequest'
}

/** Messages raised by RPCs (raise exception …). Matched exactly, or by pattern for formatted ones. */
const MESSAGE_RULES: {
  match: string | RegExp
  key: string
  params?: (m: RegExpMatchArray) => Record<string, string>
}[] = [
  // submit_leave_request raises the preview's first error code as the message
  ...LEAVE_ERRORS.map((c) => ({ match: c, key: leaveErrorKey(c) })),
  { match: 'not allowed', key: 'errNotAllowed' },
  { match: 'not_an_employee', key: 'errNotAnEmployee' },
  { match: 'waiting for HR', key: 'errWaitingForHr' },
  { match: /^no active support grant/, key: 'errNoSupportGrant' },
  { match: 'too_many_attempts', key: 'errTooManyAttempts' },
  { match: 'request is not pending', key: 'errNotPending' },
  { match: 'event is not pending', key: 'errNotPending' },
  { match: 'device is not pending', key: 'errNotPending' },
  { match: 'only pending requests can be cancelled', key: 'errNotPending' },
  { match: 'leave_already_started', key: 'errLeaveAlreadyStarted' },
  { match: 'leave is not approved', key: 'errLeaveNotApproved' },
  { match: 'ended_before_hired', key: 'errEndedBeforeHired' },
  { match: 'reason_required', key: 'errReasonRequired' },
  { match: 'cannot regularize a future day', key: 'errFutureDay' },
  { match: 'regularization_too_old', key: 'errRegTooOld' },
  { match: 'regularization_future_time', key: 'errRegFutureTime' },
  { match: 'regularization_wrong_day', key: 'errRegWrongDay' },
  { match: 'regularization_out_before_in', key: 'errRegOutBeforeIn' },
  { match: 'regularization_too_long', key: 'errRegTooLong' },
  { match: 'half day must be a single date', key: 'leaveErrHalfDayNotAllowed' },
  { match: 'end before start', key: 'errEndBeforeStart' },
  { match: /^import has (\d+) errors$/, key: 'errImportHasErrors', params: (m) => ({ n: m[1] ?? '' }) },
  { match: 'max 2000 rows per import', key: 'errImportTooManyRows' },
  { match: 'seats out of range for plan', key: 'errSeatsOutOfRange' },
  { match: 'unknown plan', key: 'errInvalidRequest' },
  { match: 'unknown tenant', key: 'errInvalidRequest' },
  { match: 'unknown leave type', key: 'errInvalidRequest' },
  { match: 'unknown timezone', key: 'errInvalidRequest' },
  { match: 'invalid status', key: 'errInvalidRequest' },
  { match: 'invalid device', key: 'errInvalidRequest' },
  { match: 'rows must be an array', key: 'errInvalidRequest' },
  { match: /^scope .+ not supported$/, key: 'errInvalidRequest' },
  { match: 'kind must be in or out', key: 'errInvalidRequest' },
  { match: 'idempotency_key required', key: 'errInvalidRequest' },
  { match: 'channel must be mobile or web', key: 'errInvalidRequest' },
  { match: 'audit_log is append-only', key: 'errNotAllowed' },
  // Step 7 · projects, evaluations, salaries
  { match: 'note_required', key: 'errNoteRequired' },
  { match: 'cycle_exists', key: 'errCycleExists' },
  { match: 'invalid_period', key: 'errEndBeforeStart' },
  { match: 'project_not_found', key: 'errInvalidRequest' },
  { match: 'not_found', key: 'errNotFound' },
  { match: 'invalid_stage', key: 'errInvalidStage' },
  { match: 'already_submitted', key: 'errAlreadySubmitted' },
  { match: 'stage_closed', key: 'errStageClosed' },
  { match: 'invalid_scores', key: 'errInvalidScores' },
  { match: 'scores_incomplete', key: 'errScoresIncomplete' },
  { match: 'not_in_cycle', key: 'errInvalidRequest' },
  { match: 'invalid_total', key: 'errInvalidTotal' },
  { match: 'run_locked', key: 'errRunLocked' },
  { match: 'own_pay', key: 'errOwnPay' },
  { match: 'own_roles', key: 'errOwnRoles' },
  { match: 'last_admin', key: 'errLastAdmin' },
  { match: 'employee_no_account', key: 'errNoAccount' },
  { match: 'employee_not_active', key: 'errEmployeeNotActive' },
  { match: 'invalid_role', key: 'errInvalidRequest' },
  { match: 'invalid_leave_type', key: 'errInvalidRequest' },
  { match: 'manager_cycle', key: 'errManagerCycle' },
  { match: 'hire_date_range', key: 'employeesDateRange' },
  { match: 'end_date_range', key: 'employeesDateRange' },
  { match: 'timesheet_future_day', key: 'errTsFuture' },
  { match: 'timesheet_not_member', key: 'errTsNotMember' },
  { match: 'timesheet_day_over_24h', key: 'errTsDay' },
  { match: 'invalid_amount', key: 'errInvalidAmount' },
  { match: 'invalid_month', key: 'errInvalidRequest' },
  { match: 'future_month', key: 'errFutureMonth' },
  { match: 'currency_mid_month', key: 'errCurrencyMidMonth' },
  { match: 'empty_run', key: 'errEmptyRun' },
  { match: 'invalid_status', key: 'errInvalidStage' },
]

const SQLSTATE_KEYS: Record<string, string> = {
  '42501': 'errNotAllowed',
  '22023': 'errInvalidRequest',
  '23505': 'errDuplicate',
  '23P01': 'errOverlap',
  '23514': 'errConstraint',
  '22003': 'errNumberTooLarge',
  '22001': 'errTextTooLong',
  '22007': 'errInvalidDate',
  '22008': 'errInvalidDate',
  '22P02': 'errInvalidRequest',
  PGRST116: 'errNotFound', // .single() found no row
  PGRST301: 'errSessionExpired', // JWT expired
  PGRST303: 'errSessionExpired',
}

const AUTH_KEYS: Record<string, string> = {
  invalid_credentials: 'authErrorInvalidCredentials',
  email_not_confirmed: 'errEmailNotConfirmed',
  over_request_rate_limit: 'errTooManyAttempts',
  over_email_send_rate_limit: 'errTooManyAttempts',
  session_expired: 'errSessionExpired',
  refresh_token_not_found: 'errSessionExpired',
  weak_password: 'errWeakPassword',
  same_password: 'errSamePassword',
  current_password_mismatch: 'webAccountErrWrongCurrent',
  current_password_invalid: 'webAccountErrWrongCurrent',
  current_password_required: 'webAccountErrWrongCurrent',
  session_not_found: 'errSessionExpired',
}

export type AppErrorKind = 'network' | 'auth' | 'forbidden' | 'rule' | 'conflict' | 'server' | 'unknown'
export interface AppError {
  kind: AppErrorKind
  key: string
  params?: Record<string, string>
  code?: string
  message?: string
  details?: unknown
  status?: number
  transient: boolean
}

interface ErrorLike {
  name?: string
  code?: string
  message?: string
  details?: unknown
  status?: number
}

function matchMessage(message: string) {
  for (const r of MESSAGE_RULES) {
    if (typeof r.match === 'string') {
      if (r.match === message) return { key: r.key }
    } else {
      const m = message.match(r.match)
      if (m) return { key: r.key, params: r.params?.(m) }
    }
  }
  return null
}

/** Normalises supabase-js (Postgrest / Auth / Functions) errors, fetch failures and thrown values. */
export function toAppError(e: unknown): AppError {
  if (e && typeof e === 'object' && 'kind' in e && 'key' in e && 'transient' in e) return e as AppError
  const err = (e ?? {}) as ErrorLike
  const message = err.message ?? (typeof e === 'string' ? e : undefined)

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  if (
    offline ||
    (err.name === 'TypeError' && /fetch|network|load failed/i.test(message ?? '')) ||
    err.name === 'AuthRetryableFetchError'
  ) {
    return { kind: 'network', key: 'errOffline', message, transient: true }
  }

  if (err.name?.startsWith('Auth') || (err.code && err.code in AUTH_KEYS)) {
    const key = (err.code && AUTH_KEYS[err.code]) ?? 'authErrorGeneric'
    return { kind: 'auth', key, code: err.code, message, status: err.status, transient: (err.status ?? 0) >= 500 }
  }

  const code = err.code
  if (code) {
    const byMessage = message ? matchMessage(message) : null
    const key = byMessage?.key ?? SQLSTATE_KEYS[code] ?? 'errUnexpected'
    const kind: AppErrorKind =
      code === '42501'
        ? 'forbidden'
        : code === '22023' || code === '23514'
          ? 'rule'
          : code === '23505' || code === '23P01'
            ? 'conflict'
            : code.startsWith('PGRST3')
              ? 'auth'
              : 'server'
    // 40001 serialization, 40P01 deadlock, 57014 cancelled/timeout, 08xxx connection, 53xxx resources, 503
    const transient =
      /^(40001|40P01|57014|08|53)/.test(code) || code === 'PGRST000' || code === 'PGRST001' || code === 'PGRST002'
    return { kind, key, params: byMessage?.params, code, message, details: err.details, status: err.status, transient }
  }

  if (message) {
    const byMessage = matchMessage(message)
    if (byMessage) return { kind: 'rule', ...byMessage, message, transient: false }
  }
  const status = err.status
  return {
    kind: status && status >= 500 ? 'server' : 'unknown',
    key: 'errUnexpected',
    message,
    status,
    transient: !!status && (status >= 500 || status === 408),
  }
}

export function isTransient(e: unknown): boolean {
  return toAppError(e).transient
}

/** Every key this module can return — the locale test checks each exists in ar + en. */
export function allErrorKeys(): string[] {
  return [
    ...new Set([
      ...REJECT_REASONS.map(rejectReasonKey),
      'rejectUnknown',
      ...LEAVE_ERRORS.map(leaveErrorKey),
      ...MESSAGE_RULES.map((r) => r.key),
      ...Object.values(SQLSTATE_KEYS),
      ...Object.values(AUTH_KEYS),
      'errOffline',
      'authErrorGeneric',
      'errUnexpected',
    ]),
  ]
}
