import type { Tone } from '@/components/StatusChip'

/** Leave request status → tone + the employee-facing word (mobile Leaves copy). */
export const REQ_STATUS: Record<string, { tone: Tone; key: string }> = {
  pending_manager: { tone: 'late', key: 'webLeaveAtManager' },
  pending_hr: { tone: 'late', key: 'webLeaveAtHr' },
  approved: { tone: 'ok', key: 'webLeaveApproved' },
  rejected: { tone: 'absent', key: 'webLeaveRejected' },
  cancelled: { tone: 'holiday', key: 'webLeaveCancelled' },
}
