import type { SettingsTab } from './api'
import { LeavePoliciesTab } from './LeavePoliciesTab'
import { ShiftsTab } from './ShiftsTab'

/** Tabs other than sites. */
export function SettingsPanel({ tab, readOnly }: { tab: Exclude<SettingsTab, 'sites'>; readOnly: boolean }) {
  return tab === 'shifts' ? <ShiftsTab readOnly={readOnly} /> : <LeavePoliciesTab readOnly={readOnly} />
}
