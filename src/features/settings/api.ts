import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { useMe } from '@/features/session/useMe'
import { qk } from '@/lib/queryClient'

// criteria / anti_cheat / audit / company tabs removed at the owner's request (2026-12-06); roles is back (D29, 2026-12-28).
export const SETTINGS_TABS = ['sites', 'departments', 'shifts', 'leave_policies', 'roles'] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

export const SITE_KINDS = ['branch', 'client', 'other'] as const
export const METHODS = ['gps', 'qr', 'wifi'] as const
export type Method = (typeof METHODS)[number]
export const RADIUS = { min: 50, max: 300, step: 10 } as const

/** `branch_id` of a site whose branch doesn't exist yet: saving creates it with the site's name. */
export const NEW_BRANCH = 'new'

export interface SiteDraft {
  id: string | null
  branch_id: string | null
  name_ar: string
  name_en: string | null
  kind: (typeof SITE_KINDS)[number]
  lat: number
  lng: number
  radius_m: number
  client_name: string | null
  allowed_methods: Method[]
  out_of_zone_policy: 'reject' | 'exception' | null
  accuracy_limit_m: number | null
  active: boolean
}

export interface GeofenceDefaults {
  radius_m: number
  accuracy_limit_m: number
  out_of_zone_policy: 'reject' | 'exception'
}

/** Tenant-wide geofence defaults from `tenants.settings.geofence`. */
export function useGeofenceDefaults(): GeofenceDefaults {
  const g = (useMe().data?.tenant?.settings?.geofence ?? {}) as Partial<GeofenceDefaults>
  return {
    radius_m: typeof g.radius_m === 'number' ? g.radius_m : 100,
    accuracy_limit_m: typeof g.accuracy_limit_m === 'number' ? g.accuracy_limit_m : 50,
    out_of_zone_policy: g.out_of_zone_policy === 'reject' ? 'reject' : 'exception',
  }
}

export const newSite = (d: GeofenceDefaults, at?: { lat: number; lng: number }): SiteDraft => ({
  id: null,
  branch_id: null,
  name_ar: '',
  name_en: null,
  kind: 'client',
  lat: at?.lat ?? 30.0444,
  lng: at?.lng ?? 31.2357,
  radius_m: d.radius_m,
  client_name: null,
  allowed_methods: ['gps'],
  out_of_zone_policy: null,
  accuracy_limit_m: null,
  active: true,
})

/** PostGIS geography input: `SRID=4326;POINT(lng lat)`. */
export const ewkt = (lat: number, lng: number) => `SRID=4326;POINT(${lng} ${lat})`

export const clampRadius = (r: number) =>
  Math.min(RADIUS.max, Math.max(RADIUS.min, Math.round(r / RADIUS.step) * RADIUS.step))

/** Problems that block saving (i18n keys by field). */
export function siteErrors(s: SiteDraft): Partial<Record<'name_ar' | 'branch_id' | 'coords' | 'accuracy', string>> {
  const e: Partial<Record<'name_ar' | 'branch_id' | 'coords' | 'accuracy', string>> = {}
  if (s.name_ar.trim().length < 2) e.name_ar = 'commonRequired'
  if (s.kind === 'branch' && !s.branch_id) e.branch_id = 'commonRequired'
  if (!Number.isFinite(s.lat) || !Number.isFinite(s.lng) || Math.abs(s.lat) > 90 || Math.abs(s.lng) > 180)
    e.coords = 'webCoordsInvalid'
  if (s.accuracy_limit_m != null && (s.accuracy_limit_m < 5 || s.accuracy_limit_m > 1000))
    e.accuracy = 'webAccuracyInvalid'
  return e
}

export function sitePayload(s: SiteDraft) {
  return {
    branch_id: s.kind === 'branch' ? s.branch_id : null,
    name_ar: s.name_ar.trim(),
    name_en: s.name_en?.trim() || null,
    kind: s.kind,
    location: ewkt(s.lat, s.lng),
    radius_m: clampRadius(s.radius_m),
    client_name: s.kind === 'branch' ? null : s.client_name?.trim() || null,
    allowed_methods: s.allowed_methods.length ? s.allowed_methods : (['gps'] as Method[]),
    out_of_zone_policy: s.out_of_zone_policy,
    accuracy_limit_m: s.accuracy_limit_m,
    active: s.active,
  }
}

/** Every site of the tenant (active or not) with coordinates, for the editor. */
export function useSiteAdmin() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'sites-admin'),
    queryFn: async (): Promise<SiteDraft[]> => {
      const { data, error } = await supabase
        .from('site_list')
        .select(
          'id, branch_id, name_ar, name_en, kind, lat, lng, radius_m, client_name, allowed_methods, out_of_zone_policy, accuracy_limit_m, active',
        )
        .order('kind')
        .order('name_ar')
      if (error) throw error
      return (data ?? []).map((r) => ({
        id: r.id!,
        branch_id: r.branch_id,
        name_ar: r.name_ar ?? '',
        name_en: r.name_en,
        kind: (SITE_KINDS as readonly string[]).includes(r.kind ?? '') ? (r.kind as SiteDraft['kind']) : 'other',
        lat: r.lat ?? 0,
        lng: r.lng ?? 0,
        radius_m: r.radius_m ?? 100,
        client_name: r.client_name,
        allowed_methods: ((r.allowed_methods ?? ['gps']) as string[]).filter((m): m is Method =>
          (METHODS as readonly string[]).includes(m),
        ),
        out_of_zone_policy:
          r.out_of_zone_policy === 'reject' || r.out_of_zone_policy === 'exception' ? r.out_of_zone_policy : null,
        accuracy_limit_m: r.accuracy_limit_m,
        active: r.active ?? true,
      }))
    },
  })
}

export function useSaveSite() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (site: SiteDraft): Promise<string> => {
      const payload = sitePayload(site)
      let created: string | null = null
      if (payload.branch_id === NEW_BRANCH) {
        const b = await supabase
          .from('branches')
          .insert({ tenant_id: s.tenantId!, name_ar: payload.name_ar, name_en: payload.name_en })
          .select('id')
          .single()
        if (b.error) throw b.error
        payload.branch_id = created = b.data.id
      }
      try {
        if (site.id) {
          const { error } = await supabase.from('sites').update(payload).eq('id', site.id)
          if (error) throw error
          return site.id
        }
        const { data, error } = await supabase
          .from('sites')
          .insert({ ...payload, tenant_id: s.tenantId! })
          .select('id')
          .single()
        if (error) throw error
        return data.id
      } catch (e) {
        // no branch without its site, so trying again doesn't make a second one
        if (created) await supabase.from('branches').delete().eq('id', created)
        throw e
      }
    },
    onSuccess: () => {
      const t = s.tenantId ?? ''
      void qc.invalidateQueries({ queryKey: qk(t, 'sites-admin') })
      void qc.invalidateQueries({ queryKey: qk(t, 'sites') })
      void qc.invalidateQueries({ queryKey: qk(t, 'org-filters') })
      void qc.invalidateQueries({ queryKey: qk(t, 'setup') })
    },
  })
}
