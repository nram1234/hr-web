import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { DEFAULT_TIMEZONE } from '@/lib/format'
import type { Json } from '@/lib/database.types'

export interface Me {
  employeeId: string | null
  nameAr: string
  nameEn: string | null
  jobTitle: string | null
  departmentAr: string | null
  departmentEn: string | null
  workType: string | null
  tenant: {
    id: string
    name: string
    nameEn: string | null
    code: string
    timezone: string
    weekendDays: number[]
    settings: Record<string, Json | undefined>
  } | null
}

/** Signed-in person + company (header, sidebar, tenant timezone for every date). */
export function useMe() {
  const session = useSession()
  return useQuery({
    queryKey: qk(session.tenantId ?? 'platform', 'me', session.userId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Me> => {
      const [emp, tenant] = await Promise.all([
        session.employeeId
          ? supabase
              .from('employees')
              .select('id, full_name_ar, full_name_en, job_title, work_type, department:departments(name_ar, name_en)')
              .eq('id', session.employeeId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        session.tenantId
          ? supabase
              .from('tenants')
              .select('id, name, name_en, code, timezone, weekend_days, settings')
              .eq('id', session.tenantId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])
      if (emp.error) throw emp.error
      if (tenant.error) throw tenant.error
      const e = emp.data as {
        full_name_ar: string
        full_name_en: string | null
        job_title: string | null
        work_type: string | null
        department: { name_ar: string; name_en: string | null } | null
      } | null
      const tn = tenant.data
      return {
        employeeId: session.employeeId,
        nameAr: e?.full_name_ar ?? session.email ?? '',
        nameEn: e?.full_name_en ?? null,
        jobTitle: e?.job_title ?? null,
        departmentAr: e?.department?.name_ar ?? null,
        departmentEn: e?.department?.name_en ?? null,
        workType: e?.work_type ?? null,
        tenant: tn
          ? {
              id: tn.id,
              name: tn.name,
              nameEn: tn.name_en,
              code: tn.code,
              timezone: tn.timezone || DEFAULT_TIMEZONE,
              weekendDays: tn.weekend_days ?? [5, 6],
              settings: (tn.settings ?? {}) as Record<string, Json | undefined>,
            }
          : null,
      }
    },
  })
}

/** Tenant timezone for formatting (falls back to Cairo while loading). */
export function useTenantTimezone(): string {
  return useMe().data?.tenant?.timezone ?? DEFAULT_TIMEZONE
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '') : name.slice(0, 2)).toUpperCase()
}

/** Localised name pair helper. */
export function pick(lang: string, ar: string | null | undefined, en: string | null | undefined): string {
  return (lang === 'en' ? en || ar : ar || en) ?? ''
}
