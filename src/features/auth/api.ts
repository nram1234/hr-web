import { supabase } from '@/lib/supabase'
import { afterSignIn, credentialsFor, isSuperAdmin, sessionFromToken } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { touchActivity } from './useIdleTimeout'

export interface TenantBranding {
  id: string
  code: string
  name: string
  name_en: string | null
  logo_path: string | null
  brand_color: string | null
  default_locale: string | null
}

export type SignInResult = { ok: true; to: string } | { ok: false; errorKey: string; params?: Record<string, string> }

export async function tenantByCode(code: string): Promise<TenantBranding | null> {
  const { data, error } = await supabase.rpc('tenant_by_code', { p_code: code.trim().toUpperCase() })
  if (error) throw error
  return (data as TenantBranding | null) ?? null
}

/**
 * Company-code sign-in (everyone in a tenant), or Super Admin sign-in (companyCode = null).
 * After sign-in the JWT's tenant must match the company code (BACKEND_API §1), else sign out.
 */
export async function signIn(input: {
  companyCode: string | null
  identifier: string
  password: string
  from?: string | null
}): Promise<SignInResult> {
  try {
    let tenant: TenantBranding | null = null
    if (input.companyCode !== null) {
      tenant = await tenantByCode(input.companyCode)
      if (!tenant) return { ok: false, errorKey: 'authErrorCompanyNotFound' }
    }
    touchActivity() // before the session exists, so an old idle clock can't end it at once
    const { data, error } = await supabase.auth.signInWithPassword(credentialsFor(input.identifier, input.password))
    if (error || !data.session) {
      const e = toAppError(error)
      return {
        ok: false,
        errorKey: e.kind === 'network' ? e.key : e.key === 'authErrorGeneric' ? 'authErrorInvalidCredentials' : e.key,
      }
    }
    const session = sessionFromToken(data.session.access_token, {
      userId: data.user?.id,
      email: data.user?.email ?? null,
    })
    if (tenant && session.tenantId !== tenant.id) {
      await supabase.auth.signOut({ scope: 'local' })
      return { ok: false, errorKey: 'authErrorWrongCompany' }
    }
    if (!tenant && !isSuperAdmin(session)) {
      await supabase.auth.signOut({ scope: 'local' })
      return { ok: false, errorKey: 'webAuthErrorNotSuperAdmin' }
    }
    return { ok: true, to: afterSignIn(session, input.from ?? null) }
  } catch (e) {
    const err = toAppError(e)
    return { ok: false, errorKey: err.kind === 'network' ? err.key : 'authErrorGeneric' }
  }
}

export async function sendPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/set-password`,
  })
  if (error) throw error
}

export async function setPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}
