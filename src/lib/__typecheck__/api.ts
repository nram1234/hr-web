// Compile-time check that the generated types match the calls the app makes (never executed).
import type { Supabase } from '@/lib/supabase'

export async function webCheckInCall(sb: Supabase) {
  const r = await sb.rpc('attendance_check', {
    p_kind: 'in',
    p_lat: 30.0285,
    p_lng: 31.4913,
    p_accuracy: 20,
    p_is_mock: false,
    p_device_hash: null,
    p_idempotency_key: crypto.randomUUID(),
    p_method: 'gps',
    p_platform: 'web',
    p_device_model: 'Chrome · macOS',
    p_channel: 'web',
  })
  return r.data
}

export async function typedReads(sb: Supabase) {
  const sites = await sb.from('site_list').select('id, name_ar, radius_m')
  const events = await sb
    .from('attendance_events')
    .select('id, kind, result, reject_reason, channel, server_time')
    .eq('channel', 'web')
  const clock = await sb.rpc('server_time')
  const webDays = await sb.rpc('web_days_by_employee', { p_from: '2026-12-01', p_to: '2026-12-31' })
  const tenant = await sb.rpc('tenant_by_code', { p_code: 'NILE-TECH' })
  const channel: string | undefined = events.data?.[0]?.channel
  const radius: number | null | undefined = sites.data?.[0]?.radius_m
  const days: number | null | undefined = webDays.data?.[0]?.web_days
  const now: string | null = clock.data
  return { channel, radius, days, now, tenant: tenant.data }
}
