import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export type TodayCounts = Record<
  'present' | 'late' | 'remote' | 'field' | 'leave' | 'absent' | 'not_yet' | 'holiday' | 'weekend',
  number
>
export interface Alert {
  type: 'mock_location' | 'repeated_absence' | 'device_change' | 'web_unusual' | string
  employee_id: string
  full_name_ar: string
  full_name_en: string | null
  at: string | null
  count: number | null
}
export interface Pending {
  leaves: number
  leaves_waiting_hr: number | null
  regularizations: number
  exceptions: number
  timesheets: number
  devices: number | null
}
export interface TenantToday {
  date: string
  total: number
  counts: TodayCounts
  avg_late_minutes: number | null
  remote_with_plan: number
  field_visits_open: number
  leave_sick: number
  by_branch: {
    branch_id: string
    name_ar: string
    name_en: string | null
    on_site: number
    total: number
    late?: number
    absent?: number
  }[]
  alerts: Alert[]
  pending: Pending
}
export interface TrendDay {
  date: string
  on_time: number
  late: number
}
export interface Filters {
  branch: string | null
  department: string | null
}

export function useTenantToday(f: Filters) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'tenant-today', f.branch, f.department),
    refetchInterval: 60_000,
    queryFn: async (): Promise<TenantToday> => {
      const { data, error } = await supabase.rpc('tenant_today', { p_branch: f.branch, p_department: f.department })
      if (error) throw error
      return data as unknown as TenantToday
    },
  })
}

export function useTenantTrend(f: Filters, days = 14) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'tenant-trend', days, f.branch, f.department),
    queryFn: async (): Promise<TrendDay[]> => {
      const { data, error } = await supabase.rpc('tenant_trend', {
        p_days: days,
        p_branch: f.branch,
        p_department: f.department,
      })
      if (error) throw error
      return (data ?? []) as unknown as TrendDay[]
    },
  })
}

export interface Option {
  id: string
  name_ar: string
  name_en: string | null
}
export function useOrgFilters() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'org-filters'),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [b, d] = await Promise.all([
        supabase.from('branches').select('id, name_ar, name_en').order('name_ar'),
        supabase.from('departments').select('id, name_ar, name_en').order('name_ar'),
      ])
      if (b.error) throw b.error
      if (d.error) throw d.error
      return { branches: (b.data ?? []) as Option[], departments: (d.data ?? []) as Option[] }
    },
  })
}

/** Status order + tone for the hero bar and KPI legend (Overview.dc.html). */
export const KPI_ORDER = [
  { key: 'present', label: 'statusPresent', tone: 'ok' },
  { key: 'late', label: 'statusLate', tone: 'late' },
  { key: 'remote', label: 'statusRemote', tone: 'remote' },
  { key: 'field', label: 'statusField', tone: 'field' },
  { key: 'leave', label: 'statusLeave', tone: 'leave' },
  { key: 'absent', label: 'statusAbsent', tone: 'absent' },
  { key: 'not_yet', label: 'statusNotYet', tone: 'holiday' },
] as const

/** Working now = present + late + remote + field. */
export const workingNow = (c: TodayCounts) => c.present + c.late + c.remote + c.field

export function trendSummary(t: TrendDay[]) {
  if (t.length === 0) return { days: 0, onTime: 0, late: 0 }
  const sum = (k: 'on_time' | 'late') => t.reduce((a, d) => a + d[k], 0)
  return { days: t.length, onTime: Math.round(sum('on_time') / t.length), late: Math.round(sum('late') / t.length) }
}
