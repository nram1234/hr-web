import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'

type Session = { access_token: string; user: { id: string; email: string } } | null
const auth = vi.hoisted(() => ({
  session: null as unknown,
  listeners: [] as ((e: string, s: unknown) => void)[],
  signOut: vi.fn(),
  signInWithPassword: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.session } }),
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
        auth.listeners.push(cb)
        queueMicrotask(() => cb('INITIAL_SESSION', auth.session))
        return { data: { subscription: { unsubscribe: () => {} } } }
      },
      signOut: auth.signOut,
      signInWithPassword: auth.signInWithPassword,
    },
  },
}))
import { AuthProvider, IDLE_MINUTES, useAuth } from './AuthProvider'
import { signIn } from './api'

const KEY = 'hr.lastActivity'
const MIN = 60_000
const seen: string[] = []
function Probe() {
  const { ready, session, signedOutReason, signOut } = useAuth()
  const state = !ready ? 'loading' : session ? 'in' : `out:${signedOutReason}`
  seen.push(state)
  return <button onClick={() => void signOut()}>{state}</button>
}
const open = () =>
  render(
    <AuthProvider queryClient={new QueryClient()}>
      <Probe />
    </AuthProvider>,
  )

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date('2026-12-23T12:00:00Z') })
  localStorage.clear()
  seen.length = 0
  auth.listeners.length = 0
  auth.session = { access_token: 'a.b.c', user: { id: 'u1', email: 'x@test' } } satisfies Session
  auth.signOut.mockReset().mockImplementation(async () => {
    auth.session = null
    auth.listeners.forEach((l) => l('SIGNED_OUT', null))
    return { error: null }
  })
})
afterEach(() => vi.useRealTimers())

test('browser closed for longer than the limit → signed out before any page is shown', async () => {
  localStorage.setItem(KEY, String(Date.now() - 3 * 60 * MIN))
  open()
  expect(await screen.findByText('out:idle')).toBeInTheDocument()
  expect(seen).not.toContain('in')
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
})

test('closed for a short while, or first visit with this version → stays signed in', async () => {
  localStorage.setItem(KEY, String(Date.now() - 10 * MIN))
  const r = open()
  expect(await screen.findByText('in')).toBeInTheDocument()
  r.unmount()
  localStorage.clear()
  open()
  expect(await screen.findByText('in')).toBeInTheDocument()
  expect(auth.signOut).not.toHaveBeenCalled()
})

test('idle in an open tab: ends after the limit; activity keeps it; a click after the limit does not revive it', async () => {
  open()
  await screen.findByText('in')
  act(() => void vi.advanceTimersByTime(20 * MIN))
  fireEvent.pointerDown(window)
  act(() => void vi.advanceTimersByTime((IDLE_MINUTES - 5) * MIN))
  expect(auth.signOut).not.toHaveBeenCalled()
  vi.setSystemTime(Date.now() + 40 * MIN) // the laptop slept: no timer ran
  fireEvent.pointerDown(window)
  expect(await screen.findByText('out:idle')).toBeInTheDocument()
})

test('sign out ends this device only', async () => {
  open()
  fireEvent.click(await screen.findByText('in'))
  await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' }))
})

test('signing in after a long absence restarts the clock before the session exists', async () => {
  localStorage.setItem(KEY, String(Date.now() - 5 * 60 * MIN))
  let at = 0
  auth.signInWithPassword.mockImplementation(async () => {
    at = Number(localStorage.getItem(KEY))
    return { data: { session: null }, error: { name: 'AuthApiError', code: 'invalid_credentials', message: 'x' } }
  })
  await signIn({ companyCode: null, identifier: 'x@test', password: 'p' })
  expect(at).toBe(Date.now())
})
