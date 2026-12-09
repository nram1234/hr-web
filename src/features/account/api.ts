import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export const PASSWORD_MIN = 8

/**
 * Change the signed-in person's own password. The auth server checks `current_password` itself
 * (Auth setting `security_update_password_require_current_password`), refuses the same password
 * (`same_password`) and anything under the server minimum (`weak_password`). No email is sent.
 * updateUser only ever acts on the user of the current access token.
 */
export async function changePassword(current: string, next: string) {
  const { error } = await supabase.auth.updateUser({ password: next, current_password: current })
  if (error) throw error
}

/** Sign out of every device (revokes all refresh tokens of this user). */
export async function signOutEverywhere() {
  const { error } = await supabase.auth.signOut({ scope: 'global' })
  if (error) throw error
}

export type Strength = 0 | 1 | 2 | 3 | 4

/** 0 = empty · 1 weak · 2 fair · 3 good · 4 strong. Guidance only — the server enforces the minimum. */
export function passwordStrength(pw: string): Strength {
  if (!pw) return 0
  if (pw.length < PASSWORD_MIN) return 1
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length
  let score = 1
  if (kinds >= 2) score++
  if (kinds >= 3 && pw.length >= 10) score++
  if (kinds >= 3 && pw.length >= 12) score++
  if (/^(.)\1+$/.test(pw) || /^(?:0123456789|12345678|password|qwerty)/i.test(pw)) score = 1
  return Math.min(score, 4) as Strength
}

export interface AccountUser {
  email: string | null
  phone: string | null
  lastSignInAt: string | null
  createdAt: string | null
}

/** Auth user details (fresh from the server, not the cached token). */
export function useAccountUser() {
  const session = useSession()
  return useQuery({
    queryKey: qk(session.tenantId ?? 'platform', 'account-user', session.userId),
    queryFn: async (): Promise<AccountUser> => {
      const { data, error } = await supabase.auth.getUser()
      if (error) throw error
      return {
        email: data.user.email ?? null,
        phone: data.user.phone || null,
        lastSignInAt: data.user.last_sign_in_at ?? null,
        createdAt: data.user.created_at ?? null,
      }
    },
  })
}
