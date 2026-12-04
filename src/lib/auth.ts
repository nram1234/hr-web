// Session claims (from the JWT custom access token hook — BACKEND_API §1) and the pure routing rules.

export type Role = 'employee' | 'team_lead' | 'project_manager' | 'hr' | 'company_admin' | 'executive'
const ROLES: readonly Role[] = ['employee', 'team_lead', 'project_manager', 'hr', 'company_admin', 'executive']

export interface AppSession {
  userId: string
  email: string | null
  tenantId: string | null
  employeeId: string | null
  roles: Role[]
  platformAdmin: boolean
}

export function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split('.')[1]
  if (!part || token.split('.').length !== 3) return {}
  try {
    const b64 = part
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(part.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const json = JSON.parse(new TextDecoder().decode(bytes)) as unknown
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export function sessionFromToken(
  accessToken: string,
  fallback: { userId?: string; email?: string | null } = {},
): AppSession {
  const c = decodeJwt(accessToken)
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  return {
    userId: str(c.sub) ?? fallback.userId ?? '',
    email: str(c.email) ?? fallback.email ?? null,
    tenantId: str(c.tenant_id),
    employeeId: str(c.employee_id),
    roles: Array.isArray(c.roles) ? c.roles.filter((r): r is Role => ROLES.includes(r as Role)) : [],
    platformAdmin: c.platform_admin === true,
  }
}

export const isHr = (s: AppSession) => s.roles.includes('hr') || s.roles.includes('company_admin')
export const isExecutive = (s: AppSession) => s.roles.includes('executive')
/** HR, company admin, executive → the HR dashboard. */
export const canUseDashboard = (s: AppSession) => !!s.tenantId && (isHr(s) || isExecutive(s))
/** Executives read everything, change nothing. */
export const isReadOnly = (s: AppSession) => !isHr(s)
/** Super Admin without a tenant. */
export const isSuperAdmin = (s: AppSession) => s.platformAdmin && !s.tenantId

export const ROUTES = {
  login: '/login',
  saLogin: '/sa/login',
  forgotPassword: '/forgot-password',
  setPassword: '/set-password',
  noAccess: '/no-access',
  me: '/me',
  hr: '/hr',
  sa: '/sa',
} as const

const PUBLIC = new Set<string>([ROUTES.login, ROUTES.saLogin, ROUTES.forgotPassword, ROUTES.setPassword])
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`)

export function homeFor(s: AppSession): string {
  if (isSuperAdmin(s)) return ROUTES.sa
  if (!s.tenantId) return ROUTES.noAccess
  if (canUseDashboard(s)) return ROUTES.hr
  return s.employeeId ? ROUTES.me : ROUTES.noAccess
}

/**
 * Where should `path` go for `session`? null = stay. Route guards only mirror RLS — the database is the real boundary.
 * `passwordSetup` = arrived from an invite / recovery link and must choose a password first.
 */
export function redirectFor(session: AppSession | null, path: string, passwordSetup = false): string | null {
  const isPublic = PUBLIC.has(path)
  if (!session) {
    if (isPublic) return null
    const from = path === '/' || path === ROUTES.noAccess ? '' : `?from=${encodeURIComponent(path)}`
    return `${under(path, ROUTES.sa) ? ROUTES.saLogin : ROUTES.login}${from}`
  }
  if (passwordSetup) return path === ROUTES.setPassword ? null : ROUTES.setPassword
  const home = homeFor(session)
  if (home === ROUTES.noAccess) return path === ROUTES.noAccess ? null : ROUTES.noAccess
  if (isPublic || path === '/' || path === ROUTES.noAccess) return home
  if (isSuperAdmin(session)) return under(path, ROUTES.sa) ? null : home
  if (under(path, ROUTES.sa)) return home
  if (under(path, ROUTES.hr) && !canUseDashboard(session)) return home
  if (under(path, ROUTES.me) && !session.employeeId) return home
  if (!under(path, ROUTES.hr) && !under(path, ROUTES.me)) return home
  return null
}

/** After sign-in: go back to `from` if this person may open it, else home. */
export function afterSignIn(session: AppSession, from: string | null): string {
  if (from && from.startsWith('/') && !from.startsWith('//') && redirectFor(session, from) === null) return from
  return homeFor(session)
}

/** Email or phone → signInWithPassword credentials. Egyptian local numbers (01…) become +20…; 00… becomes +… */
export function credentialsFor(
  identifier: string,
  password: string,
): { email: string; password: string } | { phone: string; password: string } {
  const v = identifier.trim()
  if (v.includes('@')) return { email: v.toLowerCase(), password }
  let digits = v.replace(/[\s\-().]/g, '')
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`
  else if (/^01\d{9}$/.test(digits)) digits = `+2${digits}`
  else if (/^\d+$/.test(digits)) digits = `+${digits}`
  return { phone: digits, password }
}
