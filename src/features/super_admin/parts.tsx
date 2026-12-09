import { useTranslation } from 'react-i18next'
import { StatusChip, type Tone } from '@/components/StatusChip'
import { formatDateLong, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { overdueDays, seatUse, type TenantStatus } from './api'

const STATUS: Record<TenantStatus, { tone: Tone; key: string }> = {
  active: { tone: 'ok', key: 'saStatusActive' },
  trial: { tone: 'leave', key: 'saStatusTrial' },
  past_due: { tone: 'late', key: 'saStatusPastDue' },
  suspended: { tone: 'holiday', key: 'saStatusSuspended' },
  cancelled: { tone: 'absent', key: 'saStatusCancelled' },
}

export function TenantStatusChip({ status, size }: { status: TenantStatus; size?: 'sm' | 'md' }) {
  const { t } = useTranslation()
  const s = STATUS[status] ?? { tone: 'holiday' as Tone, key: status }
  return <StatusChip tone={s.tone} label={t(s.key)} size={size} />
}

export function RenewalText({
  status,
  periodEnd,
  trialEnds,
}: {
  status: TenantStatus
  periodEnd: string | null
  trialEnds: string | null
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const date = (d: string) => formatDateLong(d, lang)
  if (status === 'trial' && trialEnds) return <span>{t('saTrialEnds', { date: date(trialEnds) })}</span>
  if (status === 'suspended') return <span className="text-tx2">{t('saSuspended')}</span>
  if (status === 'cancelled') return <span className="text-tx2">{t('saStatusCancelled')}</span>
  if (status === 'past_due') {
    const late = overdueDays(periodEnd)
    return (
      <span className="text-late-tx font-medium">
        {late > 0
          ? t('webSaOverdueDays', { n: formatNumber(late, lang) })
          : periodEnd
            ? t('webSaPaymentDue', { date: date(periodEnd) })
            : t('saStatusPastDue')}
      </span>
    )
  }
  return <span>{periodEnd ? t('saRenewsOn', { date: date(periodEnd) }) : '—'}</span>
}

export function SeatsBar({ used, seats }: { used: number; seats: number | null }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const { pct, full } = seatUse(used, seats)
  return (
    <div className="flex min-w-32 flex-col gap-1">
      <span className="font-display text-sm font-semibold tabular-nums">
        {seats
          ? t('saSeatsOf', { used: formatNumber(used, lang), seats: formatNumber(seats, lang) })
          : formatNumber(used, lang)}
      </span>
      {seats ? (
        <div
          className="bg-sunken h-1.5 overflow-hidden rounded-full"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={seats}
          aria-valuenow={used}
          aria-label={t('saDetailSeats')}
        >
          <div className={cn('h-full rounded-full', full ? 'bg-late' : 'bg-brand')} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  )
}
