import { isSecretKey } from './keys'

const jwt = (payload: object) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.sig`

test('secret keys are refused, publishable/anon keys are allowed', () => {
  expect(isSecretKey('sb_secret_abc123')).toBe(true)
  expect(isSecretKey(jwt({ role: 'service_role', iss: 'supabase' }))).toBe(true)
  expect(isSecretKey(jwt({ role: 'anon', iss: 'supabase' }))).toBe(false)
  expect(isSecretKey('sb_publishable_abc123')).toBe(false)
  expect(isSecretKey('not.a-jwt.at-all')).toBe(false)
})
