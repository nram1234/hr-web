import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import type { RolePerson } from '@/features/settings/roles'

export const WORK_TYPES = ['office', 'remote', 'field', 'hybrid'] as const
export type WorkType = (typeof WORK_TYPES)[number]
export const SORTABLE = ['full_name_ar', 'full_name_en', 'work_type', 'employee_no', 'hired_at'] as const

/** Data a person can lack, as a filter (?missing=). Pay is not here: it lives in the payroll page, for HR only. */
export const MISSING = ['shift', 'account', 'manager', 'gender'] as const
export type MissingField = (typeof MISSING)[number]
const MISSING_COLUMN = { shift: 'shift_id', account: 'user_id', manager: 'manager_id', gender: 'gender' } as const

/** Executives and company admins may have nobody above them, so no manager is not a gap for them. */
export const topOfCompany = (people: RolePerson[]) =>
  people
    .filter((p) => p.roles.includes('executive') || p.roles.includes('company_admin'))
    .map((p) => p.employee_id)
    .sort()

/** Same rule for the overview count and the filtered list, so the two numbers always agree. */
export function applyMissing<Q extends { is(c: string, v: null): Q; not(c: string, op: string, v: string): Q }>(
  q: Q,
  field: MissingField,
  top: string[],
): Q {
  const r = q.is(MISSING_COLUMN[field], null)
  return field === 'manager' && top.length > 0 ? r.not('id', 'in', `(${top.join(',')})`) : r
}

/** URL state of the employees table (?q=&type=&dept=&branch=&device=pending&missing=&left=1&page=&size=&sort=&desc=1). */
export interface EmployeeQuery {
  q: string
  type: WorkType | null
  dept: string | null
  branch: string | null
  devicePending: boolean
  missing: MissingField | null
  /** people who left instead of the current ones */
  left: boolean
  page: number
  size: number
  sort: string
  desc: boolean
}

export function parseQuery(p: URLSearchParams): EmployeeQuery {
  const type = p.get('type')
  const size = Number(p.get('size'))
  const sort = p.get('sort') ?? ''
  return {
    q: p.get('q') ?? '',
    type: (WORK_TYPES as readonly string[]).includes(type ?? '') ? (type as WorkType) : null,
    dept: p.get('dept'),
    branch: p.get('branch'),
    devicePending: p.get('device') === 'pending',
    missing: (MISSING as readonly string[]).includes(p.get('missing') ?? '')
      ? (p.get('missing') as MissingField)
      : null,
    left: p.get('left') === '1',
    page: Math.max(0, Number(p.get('page')) || 0),
    size: [25, 50, 100].includes(size) ? size : 25,
    sort: (SORTABLE as readonly string[]).includes(sort) ? sort : 'full_name_ar',
    desc: p.get('desc') === '1',
  }
}

export function toParams(q: EmployeeQuery): URLSearchParams {
  const p = new URLSearchParams()
  if (q.q) p.set('q', q.q)
  if (q.type) p.set('type', q.type)
  if (q.dept) p.set('dept', q.dept)
  if (q.branch) p.set('branch', q.branch)
  if (q.devicePending) p.set('device', 'pending')
  if (q.missing) p.set('missing', q.missing)
  if (q.left) p.set('left', '1')
  if (q.page) p.set('page', String(q.page))
  if (q.size !== 25) p.set('size', String(q.size))
  if (q.sort !== 'full_name_ar') p.set('sort', q.sort)
  if (q.desc) p.set('desc', '1')
  return p
}

/** PostgREST `or()` filter values can't carry , ( ) * % — strip them (mirrors the Dashboard's sanitizeSearch). */
export function sanitizeSearch(s: string): string {
  return s
    .replace(/[,()*%\\:"']/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export interface EmployeeRow {
  id: string
  employee_no: string | null
  full_name_ar: string
  full_name_en: string | null
  email: string | null
  phone: string | null
  job_title: string | null
  work_type: WorkType
  status: string
  ended_on: string | null
  avatar_path: string | null
  department: { name_ar: string; name_en: string | null } | null
  manager: { full_name_ar: string; full_name_en: string | null } | null
  shift: { name_ar: string; name_en: string | null; start_time: string; end_time: string; flexible: boolean } | null
  today: string
  device: { model: string | null; platform: string | null } | null
  devicePending: boolean
  mockToday: boolean
}

const COLUMNS =
  'id, employee_no, full_name_ar, full_name_en, email, phone, job_title, work_type, status, ended_on, avatar_path, manager_id, ' +
  'department:departments!employees_tenant_id_department_id_fkey(name_ar, name_en), ' +
  'shift:shifts!employees_shift_fk(name_ar, name_en, start_time, end_time, flexible)'

export function useEmployees(query: EmployeeQuery, today: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'employees', query, today),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ rows: EmployeeRow[]; total: number }> => {
      let pendingIds: string[] | null = null
      if (query.devicePending) {
        const pend = await supabase.from('devices').select('employee_id').eq('status', 'pending')
        if (pend.error) throw pend.error
        pendingIds = (pend.data ?? []).map((r) => r.employee_id)
        if (pendingIds.length === 0) return { rows: [], total: 0 }
      }
      let top: string[] = []
      if (query.missing === 'manager') {
        const roles = await supabase.rpc('company_roles')
        if (roles.error) throw roles.error
        top = topOfCompany((roles.data ?? []) as unknown as RolePerson[])
      }
      const base0 = supabase.from('employees').select(COLUMNS, { count: 'exact' })
      let q = query.left ? base0.eq('status', 'terminated') : base0.neq('status', 'terminated')
      const term = sanitizeSearch(query.q)
      if (term)
        q = q.or(
          `full_name_ar.ilike.*${term}*,full_name_en.ilike.*${term}*,email.ilike.*${term}*,employee_no.ilike.*${term}*`,
        )
      if (query.type) q = q.eq('work_type', query.type)
      if (query.dept) q = q.eq('department_id', query.dept)
      if (query.branch) q = q.eq('branch_id', query.branch)
      if (pendingIds) q = q.in('id', pendingIds)
      if (query.missing) q = applyMissing(q, query.missing, top)
      const from = query.page * query.size
      const res = await q.order(query.sort, { ascending: !query.desc }).range(from, from + query.size - 1)
      if (res.error) throw res.error
      // PostgREST can't embed the self-referencing (tenant_id, manager_id) FK → managers in a second query.
      const base = (res.data ?? []) as unknown as (Omit<
        EmployeeRow,
        'today' | 'device' | 'devicePending' | 'mockToday' | 'manager'
      > & {
        manager_id: string | null
      })[]
      const total = res.count ?? 0
      if (base.length === 0) return { rows: [], total }
      const ids = base.map((e) => e.id)
      const mgrIds = [...new Set(base.map((e) => e.manager_id).filter((x): x is string => !!x))]
      const [days, devices, mocks, mgrs] = await Promise.all([
        supabase.from('attendance_days').select('employee_id, status').eq('work_date', today).in('employee_id', ids),
        supabase
          .from('devices')
          .select('employee_id, model, platform, status')
          .in('employee_id', ids)
          .in('status', ['active', 'pending']),
        supabase
          .from('attendance_events')
          .select('employee_id')
          .eq('work_date', today)
          .eq('reject_reason', 'mock_location')
          .in('employee_id', ids),
        mgrIds.length
          ? supabase.from('employees').select('id, full_name_ar, full_name_en').in('id', mgrIds)
          : Promise.resolve({
              data: [] as { id: string; full_name_ar: string; full_name_en: string | null }[],
              error: null,
            }),
      ])
      for (const r of [days, devices, mocks, mgrs]) if (r.error) throw r.error
      const mgrOf = new Map(
        (mgrs.data ?? []).map((m) => [m.id, { full_name_ar: m.full_name_ar, full_name_en: m.full_name_en }]),
      )
      const status = new Map((days.data ?? []).map((d) => [d.employee_id, d.status as string]))
      const active = new Map<string, { model: string | null; platform: string | null }>()
      const pending = new Set<string>()
      for (const d of devices.data ?? []) {
        if (d.status === 'active') active.set(d.employee_id, { model: d.model, platform: d.platform })
        else pending.add(d.employee_id)
      }
      const mock = new Set((mocks.data ?? []).map((m) => m.employee_id))
      return {
        total,
        rows: base.map((e) => {
          const st = status.get(e.id)
          return {
            ...e,
            manager: e.manager_id ? (mgrOf.get(e.manager_id) ?? null) : null,
            today: !st || st === 'pending' ? 'not_yet' : st,
            device: active.get(e.id) ?? null,
            devicePending: pending.has(e.id),
            mockToday: mock.has(e.id),
          }
        }),
      }
    },
  })
}

/** Header counts: active + invited employees (the subtitle uses branches/departments from useOrgFilters). */
export function useEmployeeCount() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'employee-count'),
    queryFn: async () => {
      const { count, error } = await supabase
        .from('employees')
        .select('id', { count: 'exact', head: true })
        .neq('status', 'terminated')
      if (error) throw error
      return count ?? 0
    },
  })
}
