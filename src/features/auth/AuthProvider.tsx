import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { sessionFromToken, type AppSession } from '@/lib/auth'
import { arrivedForPasswordSetup } from '@/lib/authLink'
import { idleExpired, touchActivity, useIdleTimeout } from './useIdleTimeout'

export type SignedOutReason = 'idle' | 'expired' | null

interface AuthContextValue {
  ready: boolean
  session: AppSession | null
  passwordSetup: boolean
  signedOutReason: SignedOutReason
  setPasswordSetup: (v: boolean) => void
  /** True while LoginPage verifies a fresh sign-in (tenant match) — the guard must not redirect meanwhile. */
  signingIn: boolean
  setSigningIn: (v: boolean) => void
  signOut: (reason?: SignedOutReason) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** Idle sign-out (default, OPEN_QUESTIONS Q32). */
export const IDLE_MINUTES = 30
const IDLE_MS = IDLE_MINUTES * 60_000

const toApp = (s: Session | null): AppSession | null =>
  s ? sessionFromToken(s.access_token, { userId: s.user.id, email: s.user.email ?? null }) : null

export function AuthProvider({ queryClient, children }: { queryClient: QueryClient; children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<AppSession | null>(null)
  const [passwordSetup, setPasswordSetup] = useState(arrivedForPasswordSetup)
  const [signedOutReason, setSignedOutReason] = useState<SignedOutReason>(null)
  const [signingIn, setSigningIn] = useState(false)

  useEffect(() => {
    let alive = true
    if (arrivedForPasswordSetup) touchActivity() // opened an invite / recovery link just now
    // The browser was closed for longer than the idle limit: end that session before any page shows its data.
    let stale = idleExpired(IDLE_MS)
    void supabase.auth.getSession().then(async ({ data }) => {
      let current = data.session
      if (stale && current) {
        setSignedOutReason('idle')
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
        current = null
      }
      stale = false
      if (!alive) return
      setSession(toApp(current))
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (stale && s) return
      if (event === 'PASSWORD_RECOVERY') setPasswordSetup(true)
      if (event === 'SIGNED_OUT') {
        queryClient.clear() // never show the previous person's data
        setPasswordSetup(false)
      }
      if (event === 'SIGNED_IN') setSignedOutReason(null)
      setSession(toApp(s))
      setReady(true)
    })
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [queryClient])

  const signOut = useCallback(
    async (reason: SignedOutReason = null) => {
      setSignedOutReason(reason)
      await supabase.auth.signOut({ scope: 'local' }) // this device only; "everywhere" is on the account page
      queryClient.clear()
    },
    [queryClient],
  )

  useIdleTimeout(!!session, IDLE_MS, () => void signOut('idle'))

  const value = useMemo(
    () => ({ ready, session, passwordSetup, signedOutReason, setPasswordSetup, signingIn, setSigningIn, signOut }),
    [ready, session, passwordSetup, signedOutReason, signingIn, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const v = useContext(AuthContext)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

/** For pages behind the guard: the session is always present there. */
export function useSession(): AppSession {
  const { session } = useAuth()
  if (!session) throw new Error('useSession without a session')
  return session
}
