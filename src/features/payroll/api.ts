import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'

export interface Run {
  id: string
  period_month: string
  status: 'draft' | 'approved' | 'published'
  currency: string
  generated_at: string
  approved_at: string | null
  published_at: string | null
}
/** A published run that HR reopened to correct it (HR only). */
export interface Reopening {
  id: string
  reason: string
  reopened_by: string | null
  reopened_at: string
}
export interface Payslip {
  id: string
  run_id: string
  employee_id: string
  department_id: string | null
  currency: string
  base_salary: number
  allowances: number
  gross: number
  overtime_minutes: number
  overtime_pay: number
  absent_days: number
  absence_deduction: number
  late_minutes: number
  late_deduction: number
  unpaid_leave_days: number
  unpaid_leave_deduction: number
  adjustments: number
  adjustment_note: string | null
  net: number
}
export interface Compensation {
  id: string
  employee_id: string
  effective_from: string
  base_salary: number
  housing_allowance: number
  transport_allowance: number
  other_allowance: number
  currency: string
  note: string | null
}
export interface DeptTotal {
  department_id: string | null
  name_ar: string | null
  name_en: string | null
  employees: number
  gross: number
  overtime_pay: number
  deductions: number
  adjustments: number
  net: number
  run_status: string
  currency: string
}

const NUMS = [
  'base_salary',
  'allowances',
  'gross',
  'overtime_minutes',
  'overtime_pay',
  'absent_days',
  'absence_deduction',
  'late_minutes',
  'late_deduction',
  'unpaid_leave_days',
  'unpaid_leave_deduction',
  'adjustments',
  'net',
  'housing_allowance',
  'transport_allowance',
  'other_allowance',
  'employees',
  'deductions',
] as const
function numeric<T extends object>(row: T): T {
  const out = { ...row } as Record<string, unknown>
  for (const k of NUMS) if (k in out && out[k] !== null) out[k] = Number(out[k])
  return out as T
}

const PAYSLIP_COLS =
  'id, run_id, employee_id, department_id, currency, base_salary, allowances, gross, overtime_minutes, overtime_pay, absent_days, absence_deduction, late_minutes, late_deduction, unpaid_leave_days, unpaid_leave_deduction, adjustments, adjustment_note, net'

/** HR: the month's run and its payslips (RLS: HR only for drafts / others' payslips). */
export function usePayrollRun(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'payroll-run', month),
    queryFn: async (): Promise<{ run: Run | null; payslips: Payslip[]; reopenings: Reopening[] }> => {
      const r = await supabase
        .from('payroll_runs')
        .select('id, period_month, status, currency, generated_at, approved_at, published_at')
        .eq('period_month', `${month}-01`)
        .maybeSingle()
      if (r.error) throw r.error
      const run = (r.data as Run | null) ?? null
      if (!run) return { run: null, payslips: [], reopenings: [] }
      const [p, o] = await Promise.all([
        supabase.from('payslips').select(PAYSLIP_COLS).eq('run_id', run.id),
        supabase
          .from('payroll_run_reopenings')
          .select('id, reason, reopened_by, reopened_at')
          .eq('run_id', run.id)
          .order('reopened_at', { ascending: false }),
      ])
      if (p.error) throw p.error
      if (o.error) throw o.error
      return {
        run,
        payslips: ((p.data ?? []) as Payslip[]).map(numeric),
        reopenings: (o.data ?? []) as Reopening[],
      }
    },
  })
}

export function useDepartmentTotals(month: string) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'payroll-dept', month),
    queryFn: async (): Promise<DeptTotal[]> => {
      const { data, error } = await supabase.rpc('payroll_department_totals', { p_month: `${month}-01` })
      if (error) throw error
      return ((data ?? []) as DeptTotal[]).map(numeric)
    },
  })
}

export function useCompensation(enabled = true) {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'compensation'),
    enabled,
    queryFn: async (): Promise<Compensation[]> => {
      const { data, error } = await supabase
        .from('employee_compensation')
        .select(
          'id, employee_id, effective_from, base_salary, housing_allowance, transport_allowance, other_allowance, currency, note',
        )
        .order('effective_from', { ascending: false })
      if (error) throw error
      return ((data ?? []) as Compensation[]).map(numeric)
    },
  })
}

function useInvalidate() {
  const s = useSession()
  const qc = useQueryClient()
  return () => {
    const t = s.tenantId ?? ''
    for (const k of ['payroll-run', 'payroll-dept', 'compensation', 'my-payslips', 'my-compensation'])
      void qc.invalidateQueries({ queryKey: qk(t, k) })
  }
}

export function usePayrollActions() {
  const invalidate = useInvalidate()
  const opt = { onSuccess: invalidate }
  const generate = useMutation({
    mutationFn: async (month: string) => {
      const { data, error } = await supabase.rpc('generate_payroll_run', { p_month: `${month}-01` })
      if (error) throw error
      return data as { run_id: string; payslips: number; missing_compensation: string[] }
    },
    ...opt,
  })
  const setStatus = useMutation({
    mutationFn: async (v: { run: string; status: 'draft' | 'approved' | 'published'; reason?: string }) => {
      const { error } = await supabase.rpc('set_payroll_run_status', {
        p_run: v.run,
        p_status: v.status,
        p_reason: v.reason || undefined,
      })
      if (error) throw error
    },
    ...opt,
  })
  const adjust = useMutation({
    mutationFn: async ({ id, amount, note }: { id: string; amount: number; note: string }) => {
      const { error } = await supabase.rpc('adjust_payslip', {
        p_payslip: id,
        p_amount: amount,
        p_note: note || undefined,
      })
      if (error) throw error
    },
    ...opt,
  })
  return { generate, setStatus, adjust }
}

export type CompensationInput = Omit<Compensation, 'id'>
export function useAddCompensation() {
  const s = useSession()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (c: CompensationInput) => {
      const { error } = await supabase
        .from('employee_compensation')
        .insert({ ...c, tenant_id: s.tenantId!, created_by: s.employeeId ?? undefined })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

/** Employee: own published payslips (RLS) with the run month. */
export function useMyPayslips() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'my-payslips', s.employeeId),
    queryFn: async (): Promise<(Payslip & { period_month: string })[]> => {
      const { data, error } = await supabase
        .from('payslips')
        .select(`${PAYSLIP_COLS}, run:payroll_runs(period_month)`)
        .eq('employee_id', s.employeeId!)
      if (error) throw error
      type Raw = Payslip & { run: { period_month: string } | null }
      return ((data ?? []) as unknown as Raw[])
        .map(({ run, ...p }) => ({ ...numeric(p as Payslip), period_month: run?.period_month ?? '' }))
        .sort((a, b) => b.period_month.localeCompare(a.period_month))
    },
  })
}

export function useMyCompensation() {
  const s = useSession()
  return useQuery({
    queryKey: qk(s.tenantId ?? '', 'my-compensation', s.employeeId),
    queryFn: async (): Promise<Compensation[]> => {
      const { data, error } = await supabase
        .from('employee_compensation')
        .select(
          'id, employee_id, effective_from, base_salary, housing_allowance, transport_allowance, other_allowance, currency, note',
        )
        .eq('employee_id', s.employeeId!)
        .order('effective_from', { ascending: false })
      if (error) throw error
      return ((data ?? []) as Compensation[]).map(numeric)
    },
  })
}
