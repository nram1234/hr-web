import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import type { Role } from '@/lib/auth'

export type GivenRole = Exclude<Role, 'employee'>
/** Most powerful first. `key` = name, `desc` = what it allows. */
export const GIVEN_ROLES: readonly { role: GivenRole; key: string; desc: string }[] = [
  { role: 'company_admin', key: 'roleCompanyAdmin', desc: 'webRolesDescCompanyAdmin' },
  { role: 'hr', key: 'roleHr', desc: 'webRolesDescHr' },
  { role: 'executive', key: 'roleExecutive', desc: 'webRolesDescExecutive' },
  { role: 'project_manager', key: 'roleProjectManager', desc: 'webRolesDescProjectManager' },
  { role: 'team_lead', key: 'roleTeamLead', desc: 'webRolesDescTeamLead' },
]

export interface RolePerson {
  employee_id: string
  full_name_ar: string
  full_name_en: string | null
  job_title: string | null
  status: string
  has_account: boolean
  roles: GivenRole[]
}

/** Can read and change salaries, and is a final approver. */
export const seesPay = (roles: readonly GivenRole[]) => roles.includes('hr') || roles.includes('company_admin')

/** The company's only person with HR rights, and whether an executive can still approve their leave (D22). */
export function singleApprover(people: RolePerson[]): { person: RolePerson; leaveCovered: boolean } | null {
  const active = people.filter((p) => p.has_account && p.status === 'active')
  const hr = active.filter((p) => seesPay(p.roles))
  if (hr.length !== 1) return null
  const person = hr[0]!
  return { person, leaveCovered: active.some((p) => p !== person && p.roles.includes('executive')) }
}

const key = (tenant: string | null) => qk(tenant ?? '', 'company-roles')

/** Everyone in the company with their roles (HR, company admin, executive — checked on the server). */
export function useCompanyRoles(enabled = true) {
  const s = useSession()
  return useQuery({
    queryKey: key(s.tenantId),
    enabled,
    queryFn: async (): Promise<RolePerson[]> => {
      const { data, error } = await supabase.rpc('company_roles')
      if (error) throw error
      return (data ?? []) as unknown as RolePerson[]
    },
  })
}

/** Replaces the person's roles. Company admin only; never one's own (D29). */
export function useSetRoles() {
  const s = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ employee, roles }: { employee: string; roles: GivenRole[] }) => {
      const { error } = await supabase.rpc('set_user_roles', { p_employee: employee, p_roles: roles })
      if (error) throw error
    },
    // also after a refusal: someone else may have changed them; who may decide a request can change too
    onSettled: () => {
      for (const k of ['company-roles', 'leave-queue']) void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '', k) })
    },
  })
}
