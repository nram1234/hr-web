import type { SettingsTab } from './api'
import { DepartmentsTab } from './DepartmentsTab'
import { LeavePoliciesTab } from './LeavePoliciesTab'
import { RolesTab } from './RolesTab'
import { ShiftsTab } from './ShiftsTab'

/** Tabs other than sites. */
export function SettingsPanel({ tab, readOnly }: { tab: Exclude<SettingsTab, 'sites'>; readOnly: boolean }) {
  if (tab === 'roles') return <RolesTab />
  if (tab === 'departments') return <DepartmentsTab readOnly={readOnly} />
  return tab === 'shifts' ? <ShiftsTab readOnly={readOnly} /> : <LeavePoliciesTab readOnly={readOnly} />
}
