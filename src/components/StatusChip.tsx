import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

export type Tone = 'ok' | 'late' | 'absent' | 'leave' | 'remote' | 'field' | 'holiday' | 'brand'

const TONES: Record<Tone, { chip: string; dot: string }> = {
  ok: { chip: 'bg-ok-bg text-ok-tx', dot: 'bg-ok' },
  late: { chip: 'bg-late-bg text-late-tx', dot: 'bg-late' },
  absent: { chip: 'bg-absent-bg text-absent-tx', dot: 'bg-absent' },
  leave: { chip: 'bg-leave-bg text-leave-tx', dot: 'bg-leave' },
  remote: { chip: 'bg-remote-bg text-remote-tx', dot: 'bg-remote' },
  field: { chip: 'bg-field-bg text-field-tx', dot: 'bg-field' },
  holiday: { chip: 'bg-holiday-bg text-holiday-tx', dot: 'bg-holiday' },
  brand: { chip: 'bg-tint text-brand', dot: 'bg-brand' },
}

/** Day / request / event status → tone + i18n key. Unknown → holiday tone with the raw value. */
export const STATUS: Record<string, { tone: Tone; key: string }> = {
  present: { tone: 'ok', key: 'statusPresent' },
  on_time: { tone: 'ok', key: 'statusPresent' },
  late: { tone: 'late', key: 'statusLate' },
  absent: { tone: 'absent', key: 'statusAbsent' },
  leave: { tone: 'leave', key: 'statusLeave' },
  on_leave: { tone: 'leave', key: 'statusLeave' },
  half_day: { tone: 'leave', key: 'statusHalfDay' },
  remote: { tone: 'remote', key: 'statusRemote' },
  field: { tone: 'field', key: 'statusField' },
  holiday: { tone: 'holiday', key: 'statusHoliday' },
  weekend: { tone: 'holiday', key: 'statusWeekend' },
  not_checked_in: { tone: 'holiday', key: 'webStatusNotCheckedIn' },
  not_yet: { tone: 'holiday', key: 'statusNotYet' },
  checked_out: { tone: 'brand', key: 'webStatusCheckedOut' },
  pending: { tone: 'late', key: 'statusPending' },
  pending_manager: { tone: 'late', key: 'statusPending' },
  pending_hr: { tone: 'late', key: 'statusPending' },
  pending_exception: { tone: 'late', key: 'statusPending' },
  approved: { tone: 'ok', key: 'statusApproved' },
  accepted: { tone: 'ok', key: 'statusAccepted' },
  rejected: { tone: 'absent', key: 'statusRejected' },
  cancelled: { tone: 'holiday', key: 'statusCancelled' },
  active: { tone: 'ok', key: 'statusActive' },
  invited: { tone: 'leave', key: 'statusInvited' },
  inactive: { tone: 'holiday', key: 'statusInactive' },
  suspended: { tone: 'absent', key: 'statusSuspended' },
  trial: { tone: 'leave', key: 'statusTrial' },
}

export function Dot({ tone, className }: { tone: Tone; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-full', TONES[tone].dot, className)} />
}

/** Status is always dot + word, never colour alone. */
export function StatusChip({
  status,
  tone,
  label,
  className,
  size = 'md',
}: {
  status?: string
  tone?: Tone
  label?: string
  className?: string
  size?: 'sm' | 'md'
}) {
  const { t, i18n } = useTranslation()
  const known = status ? STATUS[status] : undefined
  const tn: Tone = tone ?? known?.tone ?? 'holiday'
  const text = label ?? (known && i18n.exists(known.key) ? t(known.key) : (status ?? ''))
  return (
    <span
      className={cn(
        'rounded-pill inline-flex items-center gap-1.5 font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2.5 text-xs' : 'h-7 px-3 text-[13px]',
        TONES[tn].chip,
        className,
      )}
    >
      <Dot tone={tn} />
      {text}
    </span>
  )
}

/** "ويب" badge for attendance events coming from the browser (D20). */
export function ChannelBadge({ channel }: { channel: string | null | undefined }) {
  const { t } = useTranslation()
  if (channel !== 'web') return null
  return (
    <span className="rounded-field border-bd2 text-brand inline-flex h-5 items-center border px-1.5 text-[11px] font-semibold">
      {t('webChannelWeb')}
    </span>
  )
}
