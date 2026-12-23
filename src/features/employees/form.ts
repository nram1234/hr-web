import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError, FunctionsFetchError, FunctionsRelayError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { toLatinDigits } from '@/lib/digits'
import { qk } from '@/lib/queryClient'
import { addDays } from '@/features/projects/logic'
import { WORK_TYPES } from './api'

/** `hybrid_schedule` keys = Postgres dow 0..6. */
export const DOW_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export type DowKey = (typeof DOW_KEYS)[number]
export const EMPLOYEE_STATUSES = ['invited', 'active', 'suspended', 'terminated'] as const
export const GENDERS = ['female', 'male'] as const
export type Gender = (typeof GENDERS)[number]

const optText = z
  .string()
  .trim()
  .transform((v) => v || null)
/** Same limits as the database (migration 52). */
export const NAME_MAX = 120
export const EMPLOYEE_NO_MAX = 40
export const MIN_DATE = '1950-01-01'
/** One year from today; a leap day falls back to 28 February like the server. */
export const maxDate = (now = new Date()) => {
  const [y, md] = [now.getUTCFullYear() + 1, now.toISOString().slice(5, 10)]
  return `${y}-${md === '02-29' ? '02-28' : md}`
}

const optId = z.string().transform((v) => v || null)

export function employeeSchema(t: (k: string) => string) {
  const text = (max: number) =>
    z
      .string()
      .trim()
      .max(max, t('employeesTooLong'))
      .transform((v) => v || null)
  const date = optText.refine((v) => !v || (v >= MIN_DATE && v <= maxDate()), t('employeesDateRange'))
  return z
    .object({
      full_name_ar: z.string().trim().min(2, t('commonRequired')).max(NAME_MAX, t('employeesTooLong')),
      full_name_en: text(NAME_MAX),
      email: z
        .string()
        .trim()
        .refine((v) => !v || z.email().safeParse(v).success, t('employeesInvalidEmail'))
        .transform((v) => v.toLowerCase() || null),
      phone: z
        .string()
        .trim()
        .transform(toLatinDigits)
        .refine((v) => !v || /^\+?[0-9 ]{8,16}$/.test(v), t('webEmpInvalidPhone'))
        .transform((v) => v.replace(/\s/g, '') || null),
      employee_no: text(EMPLOYEE_NO_MAX),
      job_title: text(NAME_MAX),
      department_id: optId,
      branch_id: optId,
      manager_id: optId,
      shift_id: optId,
      work_type: z.enum(WORK_TYPES),
      hybrid_schedule: z.record(z.string(), z.enum(['office', 'remote'])),
      hired_at: date,
      /** last day of work, only with status `terminated`; pays the last month up to it */
      ended_on: date,
      // required on the hire form (L8-3): decides which leave types the employee can request
      gender: z
        .string()
        .refine((v) => (GENDERS as readonly string[]).includes(v), t('commonRequired'))
        .transform((v) => v as Gender),
      status: z.enum(EMPLOYEE_STATUSES),
      site_ids: z.array(z.string()),
    })
    .refine((v) => v.email || v.phone, { path: ['email'], message: t('employeesEmailOrPhone') })
    .refine((v) => v.status !== 'terminated' || v.ended_on, { path: ['ended_on'], message: t('commonRequired') })
    .refine((v) => v.status !== 'terminated' || !v.ended_on || !v.hired_at || v.ended_on >= addDays(v.hired_at, -1), {
      path: ['ended_on'],
      message: t('errEndedBeforeHired'),
    })
}
export type EmployeeFormIn = z.input<ReturnType<typeof employeeSchema>>
export type EmployeeFormOut = z.output<ReturnType<typeof employeeSchema>>

export const emptyForm = (): EmployeeFormIn => ({
  full_name_ar: '',
  full_name_en: '',
  email: '',
  phone: '',
  employee_no: '',
  job_title: '',
  department_id: '',
  branch_id: '',
  manager_id: '',
  shift_id: '',
  work_type: 'office',
  hybrid_schedule: {},
  hired_at: '',
  ended_on: '',
  gender: '',
  status: 'invited',
  site_ids: [],
})

/** Client-writable columns only (never `user_id`, `tenant_id` on update). */
export function toPayload(v: EmployeeFormOut) {
  return {
    full_name_ar: v.full_name_ar,
    full_name_en: v.full_name_en,
    email: v.email,
    phone: v.phone,
    employee_no: v.employee_no,
    job_title: v.job_title,
    department_id: v.department_id,
    branch_id: v.branch_id,
    manager_id: v.manager_id,
    shift_id: v.shift_id,
    work_type: v.work_type,
    hybrid_schedule: v.work_type === 'hybrid' ? v.hybrid_schedule : null,
    hired_at: v.hired_at,
    gender: v.gender,
  }
}

export interface Opt {
  id: string
  name_ar: string
  name_en: string | null
}
export interface ManagerOpt extends Opt {
  manager_id: string | null
}
/** Who can manage `id`: not themselves and nobody below them (the server refuses a cycle too). */
export function possibleManagers(all: ManagerOpt[], id: string | null): ManagerOpt[] {
  if (!id) return all
  const below = new Set([id])
  for (let n = 0; n !== below.size;) {
    n = below.size
    for (const m of all) if (m.manager_id && below.has(m.manager_id)) below.add(m.id)
  }
  return all.filter((m) => !below.has(m.id))
}

export function useFormOptions() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'employee-form-options'),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [mgr, shifts, sites] = await Promise.all([
        supabase
          .from('employees')
          .select('id, full_name_ar, full_name_en, manager_id')
          .in('status', ['active', 'invited'])
          .order('full_name_ar'),
        supabase.from('shifts').select('id, name_ar, name_en').eq('active', true).order('name_ar'),
        supabase.from('site_list').select('id, name_ar, name_en, kind').eq('active', true).order('name_ar'),
      ])
      for (const r of [mgr, shifts, sites]) if (r.error) throw r.error
      return {
        managers: (mgr.data ?? []).map((m) => ({
          id: m.id,
          name_ar: m.full_name_ar,
          name_en: m.full_name_en,
          manager_id: m.manager_id ?? null,
        })) as ManagerOpt[],
        shifts: (shifts.data ?? []) as Opt[],
        sites: (sites.data ?? []) as (Opt & { kind: string })[],
      }
    },
  })
}

export function useEmployeeForEdit(id: string | null) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'employee-edit', id),
    enabled: !!id,
    queryFn: async (): Promise<EmployeeFormIn> => {
      const [e, sites] = await Promise.all([
        supabase
          .from('employees')
          .select(
            'full_name_ar, full_name_en, email, phone, employee_no, job_title, department_id, branch_id, manager_id, shift_id, work_type, hybrid_schedule, hired_at, ended_on, gender, status',
          )
          .eq('id', id!)
          .single(),
        supabase.from('employee_sites').select('site_id').eq('employee_id', id!),
      ])
      if (e.error) throw e.error
      if (sites.error) throw sites.error
      const d = e.data
      return {
        full_name_ar: d.full_name_ar,
        full_name_en: d.full_name_en ?? '',
        email: d.email ?? '',
        phone: d.phone ?? '',
        employee_no: d.employee_no ?? '',
        job_title: d.job_title ?? '',
        department_id: d.department_id ?? '',
        branch_id: d.branch_id ?? '',
        manager_id: d.manager_id ?? '',
        shift_id: d.shift_id ?? '',
        work_type: d.work_type as EmployeeFormIn['work_type'],
        hybrid_schedule: (d.hybrid_schedule ?? {}) as Record<string, 'office' | 'remote'>,
        hired_at: d.hired_at ?? '',
        ended_on: d.ended_on ?? '',
        gender: d.gender ?? '',
        status: d.status as EmployeeFormIn['status'],
        site_ids: (sites.data ?? []).map((r) => r.site_id),
      }
    },
  })
}

export function useSaveEmployee() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, v }: { id: string | null; v: EmployeeFormOut }): Promise<string> => {
      let empId = id
      if (!empId) {
        const { data, error } = await supabase
          .from('employees')
          .insert({ ...toPayload(v), tenant_id: s.tenantId!, status: 'invited' })
          .select('id')
          .single()
        if (error) throw error
        empId = data.id
      } else {
        const { error } = await supabase
          .from('employees')
          .update({ ...toPayload(v), status: v.status, ended_on: v.status === 'terminated' ? v.ended_on : null })
          .eq('id', empId)
        if (error) throw error
      }
      const del = await supabase.from('employee_sites').delete().eq('employee_id', empId)
      if (del.error) throw del.error
      const sites = v.work_type === 'field' || v.work_type === 'hybrid' ? v.site_ids : []
      if (sites.length) {
        const ins = await supabase
          .from('employee_sites')
          .insert(sites.map((site_id) => ({ tenant_id: s.tenantId!, employee_id: empId!, site_id })))
        if (ins.error) throw ins.error
      }
      return empId
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '') }),
  })
}

/** Employees waiting for an account. */
export function useInvitable(enabled: boolean) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'invitable'),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('employees')
        .select('id, full_name_ar, full_name_en, email, phone')
        .is('user_id', null)
        .eq('status', 'invited')
        .order('full_name_ar')
      if (error) throw error
      return data ?? []
    },
  })
}

export class InviteUnavailable extends Error {}

/** `invite-employees` Edge Function. Not deployed yet (S-04) → InviteUnavailable, shown as a calm message. */
export function inviteEmployees(ids: string[]): Promise<{ invited: number; skipped: number }> {
  return inviteEmployeesWith(ids)
}

/** Same, with extra body fields (`tenant_admin: true` for Super Admin onboarding). */
export async function inviteEmployeesWith(
  ids: string[],
  extra: { tenant_admin?: boolean } = {},
): Promise<{ invited: number; skipped: number }> {
  const { data, error } = await supabase.functions.invoke('invite-employees', {
    body: { employee_ids: ids, redirect_to: `${window.location.origin}/set-password`, ...extra },
  })
  if (error) {
    const status = error instanceof FunctionsHttpError ? (error.context as Response | undefined)?.status : undefined
    if (status === 404 || error instanceof FunctionsFetchError || error instanceof FunctionsRelayError)
      throw new InviteUnavailable()
    throw error
  }
  const d = (data ?? {}) as { invited?: unknown[]; skipped?: unknown[] }
  return { invited: d.invited?.length ?? 0, skipped: d.skipped?.length ?? 0 }
}
