import { afterSignIn, credentialsFor, homeFor, redirectFor, sessionFromToken, type AppSession } from './auth'

const b64url = (o: object) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const jwt = (claims: object) => `${b64url({ alg: 'HS256' })}.${b64url(claims)}.sig`

const s = (p: Partial<AppSession>): AppSession => ({
  userId: 'u',
  email: null,
  tenantId: 't',
  employeeId: 'e',
  roles: ['employee'],
  platformAdmin: false,
  ...p,
})
const hr = s({ roles: ['employee', 'hr'] })
const admin = s({ roles: ['company_admin'], employeeId: null })
const exec = s({ roles: ['employee', 'executive'] })
const emp = s({})
const lead = s({ roles: ['employee', 'team_lead'] })
const sa = s({ tenantId: null, employeeId: null, roles: [], platformAdmin: true })
const orphan = s({ tenantId: null, employeeId: null, roles: [] })

test('claims are parsed from the access token (incl. Arabic email + unknown roles dropped)', () => {
  const session = sessionFromToken(
    jwt({
      sub: 'u1',
      email: 'هالة@x.test',
      tenant_id: 't1',
      employee_id: 'e1',
      roles: ['hr', 'employee', 'god'],
      platform_admin: false,
    }),
  )
  expect(session).toEqual({
    userId: 'u1',
    email: 'هالة@x.test',
    tenantId: 't1',
    employeeId: 'e1',
    roles: ['hr', 'employee'],
    platformAdmin: false,
  })
  expect(sessionFromToken('garbage', { userId: 'x' })).toMatchObject({
    userId: 'x',
    tenantId: null,
    roles: [],
    platformAdmin: false,
  })
  expect(sessionFromToken(jwt({ sub: 'a', platform_admin: true })).platformAdmin).toBe(true)
})

test('home by role', () => {
  expect(homeFor(sa)).toBe('/sa')
  expect(homeFor(hr)).toBe('/hr')
  expect(homeFor(admin)).toBe('/hr')
  expect(homeFor(exec)).toBe('/hr')
  expect(homeFor(emp)).toBe('/me')
  expect(homeFor(lead)).toBe('/me')
  expect(homeFor(orphan)).toBe('/no-access')
})

test('signed out → login with from (sa paths → sa login)', () => {
  expect(redirectFor(null, '/login')).toBeNull()
  expect(redirectFor(null, '/forgot-password')).toBeNull()
  expect(redirectFor(null, '/')).toBe('/login')
  expect(redirectFor(null, '/hr/employees')).toBe('/login?from=%2Fhr%2Femployees')
  expect(redirectFor(null, '/sa/tenants')).toBe('/sa/login?from=%2Fsa%2Ftenants')
})

test('role guards mirror RLS', () => {
  expect(redirectFor(emp, '/hr')).toBe('/me')
  expect(redirectFor(emp, '/hr/employees')).toBe('/me')
  expect(redirectFor(emp, '/sa')).toBe('/me')
  expect(redirectFor(emp, '/me/leaves')).toBeNull()
  expect(redirectFor(hr, '/hr/employees')).toBeNull()
  expect(redirectFor(hr, '/me')).toBeNull() // HR people are employees too
  expect(redirectFor(admin, '/me')).toBe('/hr') // company admin without an employee row
  expect(redirectFor(exec, '/hr/reports')).toBeNull()
  expect(redirectFor(sa, '/hr')).toBe('/sa')
  expect(redirectFor(sa, '/sa/tenants')).toBeNull()
  expect(redirectFor(orphan, '/me')).toBe('/no-access')
  expect(redirectFor(orphan, '/no-access')).toBeNull()
  expect(redirectFor(hr, '/no-access')).toBe('/hr')
  expect(redirectFor(hr, '/somewhere-else')).toBe('/hr')
})

test('signed in on a public page → home; password setup wins', () => {
  expect(redirectFor(hr, '/login')).toBe('/hr')
  expect(redirectFor(emp, '/')).toBe('/me')
  expect(redirectFor(emp, '/me', true)).toBe('/set-password')
  expect(redirectFor(emp, '/set-password', true)).toBeNull()
  expect(redirectFor(emp, '/set-password')).toBe('/me')
})

test('after sign-in returns to an allowed "from" only', () => {
  expect(afterSignIn(hr, '/hr/leaves')).toBe('/hr/leaves')
  expect(afterSignIn(emp, '/hr/leaves')).toBe('/me')
  expect(afterSignIn(emp, '//evil.example')).toBe('/me')
  expect(afterSignIn(emp, null)).toBe('/me')
})

test('email or phone credentials', () => {
  expect(credentialsFor(' Hala.Ramadan@NileTech.test ', 'p')).toEqual({
    email: 'hala.ramadan@niletech.test',
    password: 'p',
  })
  expect(credentialsFor('0101 234 5678', 'p')).toEqual({ phone: '+201012345678', password: 'p' })
  expect(credentialsFor('00966501234567', 'p')).toEqual({ phone: '+966501234567', password: 'p' })
  expect(credentialsFor('+20 101-234-5678', 'p')).toEqual({ phone: '+201012345678', password: 'p' })
})
