// Guard against shipping a privileged Supabase key to the browser.

/** True for `sb_secret_…` keys and legacy JWT keys whose payload says `role: service_role`. */
export function isSecretKey(k: string): boolean {
  if (/service_role|sb_secret_/.test(k)) return true
  const payload = k.split('.')[1]
  if (!payload) return false
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    return (JSON.parse(json) as { role?: string }).role === 'service_role'
  } catch {
    return false
  }
}
