import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { applyMissing, topOfCompany, type MissingField } from '@/features/employees/api'
import { singleApprover, useCompanyRoles, type RolePerson } from '@/features/settings/roles'
import { isHr, ROUTES } from '@/lib/auth'
import { qk } from '@/lib/queryClient'

/** A request counts as waiting too long after this many days. */
export const WAITING_DAYS = 2

export type MissingCounts = Record<
  MissingField | 'pay' | 'leaveTypes' | 'leaves' | 'regularizations' | 'exceptions',
  number
>
export interface MissingLine {
  key: string
  to: string
  /** null = the line is a yes/no fact, without a number */
  n: number | null
}

/** Only what needs work, most blocking first. `leaveTypes` is the number of active types, so 0 is the problem. */
export function missingLines(c: MissingCounts, people: RolePerson[]): MissingLine[] {
  const hr = ROUTES.hr
  const counted: MissingLine[] = [
    { key: 'webMissingPay', n: c.pay, to: `${hr}/payroll?tab=compensation&missing=1` },
    { key: 'webMissingShift', n: c.shift, to: `${hr}/employees?missing=shift` },
    { key: 'webMissingAccount', n: c.account, to: `${hr}/employees?missing=account` },
    { key: 'webMissingManager', n: c.manager, to: `${hr}/employees?missing=manager` },
    { key: 'webMissingGender', n: c.gender, to: `${hr}/employees?missing=gender` },
    { key: 'webMissingLeaves', n: c.leaves, to: `${hr}/leaves` },
    { key: 'webMissingRegularizations', n: c.regularizations, to: `${hr}/attendance?tab=regularizations` },
    { key: 'webMissingExceptions', n: c.exceptions, to: `${hr}/attendance?tab=exceptions` },
  ]
  return [
    ...(c.leaveTypes === 0 ? [{ key: 'webMissingLeaveTypes', n: null, to: `${hr}/settings?tab=leave_policies` }] : []),
    ...(singleApprover(people) ? [{ key: 'webMissingApprover', n: null, to: `${hr}/settings?tab=roles` }] : []),
    ...counted.filter((l) => l.n! > 0),
  ]
}

const COUNT = { count: 'exact', head: true } as const

/**
 * What HR still has to complete, for the whole company. HR only: the pay count reads salaries, and for anyone else RLS
 * hides them, so everybody would look unpaid. That is also why it waits for `company_roles`, which checks the role live.
 */
export function useMissing(today: string) {
  const s = useSession()
  const roles = useCompanyRoles(isHr(s))
  const people = roles.data
  const counts = useQuery({
    queryKey: qk(s.tenantId ?? '', 'missing', today, people ? topOfCompany(people) : null),
    enabled: isHr(s) && !!people,
    // people come back here right after fixing a line
    staleTime: 0,
    queryFn: async (): Promise<MissingCounts> => {
      const before = new Date(Date.now() - WAITING_DAYS * 86_400_000).toISOString()
      const top = topOfCompany(people!)
      const staff = (f: MissingField) =>
        applyMissing(supabase.from('employees').select('id', COUNT).neq('status', 'terminated'), f, top)
      const open = ['pending_manager', 'pending_hr'] as const
      const res = await Promise.all([
        staff('shift'),
        staff('account'),
        staff('manager'),
        staff('gender'),
        // no salary in effect today = nothing joined
        supabase
          .from('employees')
          .select('id, comp:employee_compensation!employee_compensation_tenant_id_employee_id_fkey(id)', COUNT)
          .neq('status', 'terminated')
          .lte('comp.effective_from', today)
          .is('comp', null),
        supabase.from('leave_types').select('id', COUNT).eq('active', true),
        supabase.from('leave_requests').select('id', COUNT).in('status', open).lt('created_at', before),
        supabase.from('regularization_requests').select('id', COUNT).in('status', open).lt('created_at', before),
        supabase
          .from('attendance_events')
          .select('id', COUNT)
          .eq('result', 'pending_exception')
          .lt('server_time', before),
      ])
      const n = res.map((r) => {
        if (r.error) throw r.error
        // a missing count must not read as "nothing missing"
        if (r.count === null || r.count === undefined) throw new Error('count missing')
        return r.count
      }) as [number, number, number, number, number, number, number, number, number]
      return {
        shift: n[0],
        account: n[1],
        manager: n[2],
        gender: n[3],
        pay: n[4],
        leaveTypes: n[5],
        leaves: n[6],
        regularizations: n[7],
        exceptions: n[8],
      }
    },
  })
  return {
    lines: counts.data && people ? missingLines(counts.data, people) : [],
    error: roles.error ?? counts.error,
    retry: () => void (roles.error ? roles.refetch() : counts.refetch()),
  }
}
