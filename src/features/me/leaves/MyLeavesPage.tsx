import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Paperclip, Plus } from 'lucide-react'
import { PageHeader, Card } from '@/components/PageHeader'
import { StatusChip } from '@/components/StatusChip'
import { QueryState, EmptyState } from '@/components/States'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Segmented } from '@/components/Select'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/Toast'
import { useMe, pick } from '@/features/session/useMe'
import { formatDateLong, formatDateShort, formatNumber, localDateKey } from '@/lib/format'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { isPending, useCancelLeave, useMyLeaves, type Balance, type LeaveType, type MyRequest } from './api'
import { LeaveRequestDialog } from './LeaveRequestDialog'
import { REQ_STATUS } from './status'

export default function MyLeavesPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const me = useMe().data
  const tz = me?.tenant?.timezone ?? 'Africa/Cairo'
  const today = localDateKey(new Date(), tz)
  const q = useMyLeaves(today)
  const [tab, setTab] = useState<'requests' | 'holidays'>('requests')
  const [open, setOpen] = useState(false)
  const [cancelling, setCancelling] = useState<MyRequest | null>(null)
  const cancel = useCancelLeave()
  const approved = cancelling?.status === 'approved'

  return (
    <>
      <PageHeader
        title={t('leavesTitle')}
        actions={
          <Button onClick={() => setOpen(true)} disabled={!q.data}>
            <Plus className="size-4" aria-hidden /> {t('webLeaveNew')}
          </Button>
        }
      />
      <QueryState query={q}>
        {(data) => {
          const typeOf = new Map(data.types.map((ty) => [ty.id, ty]))
          const balOf = new Map(data.balances.map((b) => [b.leave_type_id, b]))
          const annual = data.types.find((ty) => ty.code === 'annual')
          const annualBal = annual ? balOf.get(annual.id) : undefined
          const others = data.types.filter((ty) => ty.tracks_balance && ty !== annual && balOf.has(ty.id))
          return (
            <>
              <div className="flex flex-wrap gap-4">
                {annual && annualBal && <AnnualCard type={annual} bal={annualBal} />}
                <ul
                  className="grid flex-[2_1_420px] grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3"
                  aria-label={t('webLeaveBalances')}
                >
                  {others.map((ty) => (
                    <BalanceTile key={ty.id} type={ty} bal={balOf.get(ty.id)!} />
                  ))}
                </ul>
              </div>
              <Card
                title={
                  <Segmented
                    label={t('leavesTitle')}
                    value={tab}
                    onChange={setTab}
                    options={[
                      { value: 'requests', label: t('webLeaveMine') },
                      { value: 'holidays', label: t('leavesTabHolidays') },
                    ]}
                  />
                }
              >
                {tab === 'requests' ? (
                  data.requests.length === 0 ? (
                    <EmptyState title={t('webLeaveNoRequests')} />
                  ) : (
                    <ul className="divide-bd flex flex-col divide-y">
                      {data.requests.map((r) => {
                        const ty = typeOf.get(r.leave_type_id)
                        const st = REQ_STATUS[r.status]
                        return (
                          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <b className="text-sm font-semibold">
                                {ty ? pick(lang, ty.name_ar, ty.name_en) : '—'} ·{' '}
                                {r.half_day
                                  ? t('webLeaveHalfDay')
                                  : t('webLeaveDays', {
                                      count: Number(r.working_days),
                                      n: formatNumber(Number(r.working_days), lang),
                                    })}
                              </b>
                              <span className="text-tx2 text-[13px]">
                                {r.start_date === r.end_date
                                  ? formatDateShort(r.start_date, lang)
                                  : `${formatDateShort(r.start_date, lang)} – ${formatDateShort(r.end_date, lang)}`}
                                {r.attachment_path && (
                                  <>
                                    {' · '}
                                    <Paperclip className="inline size-3.5" aria-label={t('webLeaveHasAttachment')} />
                                  </>
                                )}
                                {r.decision_note && <> · «{r.decision_note}»</>}
                              </span>
                            </div>
                            <StatusChip
                              tone={st?.tone}
                              status={r.status}
                              label={st ? t(st.key) : undefined}
                              size="sm"
                            />
                            {isPending(r.status) || (r.status === 'approved' && r.start_date > today) ? (
                              <Button size="sm" variant="outline" onClick={() => setCancelling(r)}>
                                {t(r.status === 'approved' ? 'webLeaveCancelApproved' : 'webLeaveCancel')}
                              </Button>
                            ) : r.status === 'approved' && r.end_date >= today ? (
                              <span className="text-tx3 text-xs">{t('webLeaveStartedHint')}</span>
                            ) : null}
                          </li>
                        )
                      })}
                    </ul>
                  )
                ) : data.holidays.length === 0 ? (
                  <EmptyState />
                ) : (
                  <ul className="divide-bd flex flex-col divide-y">
                    {data.holidays.map((h) => (
                      <li key={h.date} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <b className="font-semibold">{pick(lang, h.name_ar, h.name_en)}</b>
                        <span className="text-tx2">{formatDateLong(h.date, lang)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              {open && (
                <LeaveRequestDialog types={data.types} balances={balOf} today={today} onClose={() => setOpen(false)} />
              )}
            </>
          )
        }}
      </QueryState>
      <ConfirmDialog
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={t(approved ? 'webLeaveCancelApprovedTitle' : 'webLeaveCancelTitle')}
        body={t(approved ? 'webLeaveCancelApprovedBody' : 'webLeaveCancelBody')}
        confirmLabel={t(approved ? 'webLeaveCancelApproved' : 'webLeaveCancel')}
        danger
        onConfirm={async () => {
          try {
            await cancel.mutateAsync(cancelling!.id)
            toast.success(t('webLeaveCancelled'))
          } catch (e) {
            toast.error(t(toAppError(e).key))
          }
          setCancelling(null)
        }}
      />
    </>
  )
}

function AnnualCard({ type, bal }: { type: LeaveType; bal: Balance }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const total = Number(bal.entitled) + Number(bal.carried) + Number(bal.adjusted)
  return (
    <section
      aria-labelledby="annual-title"
      className="rounded-card-lg bg-navy text-on-sidebar flex flex-[1_1_300px] items-center gap-5 px-5.5 py-5"
    >
      <span className="num text-coral font-display text-[44px] leading-none">
        {formatNumber(Number(bal.available), lang)}
      </span>
      <div className="flex flex-col gap-1">
        <h2 id="annual-title" className="text-sidebar-soft text-sm">
          {pick(lang, type.name_ar, type.name_en)}
        </h2>
        <b className="text-[17px] font-semibold">
          {t('webLeaveRemaining', { n: formatNumber(Number(bal.available), lang) })}
        </b>
        <span className="text-sidebar-muted text-[13px]">
          {t(type.accrual?.daily ? 'webLeaveAccruedOf' : 'webLeaveOf', { n: formatNumber(total, lang) })}
          {Number(bal.pending) > 0 && (
            <> · {t('webLeavePendingDays', { n: formatNumber(Number(bal.pending), lang) })}</>
          )}
        </span>
      </div>
    </section>
  )
}

function BalanceTile({ type, bal }: { type: LeaveType; bal: Balance }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const total = Number(bal.entitled) + Number(bal.carried) + Number(bal.adjusted)
  const pct = total > 0 ? Math.min(100, Math.round((Number(bal.available) / total) * 100)) : 0
  return (
    <li className="rounded-card border-bd bg-surface flex flex-col gap-2 border p-4">
      <span className="text-tx2 text-[13px]">{pick(lang, type.name_ar, type.name_en)}</span>
      <span>
        <b className="num font-display text-xl">{formatNumber(Number(bal.available), lang)}</b>{' '}
        <span className="text-tx3 text-xs">
          {total > 0
            ? t(type.accrual?.daily ? 'webLeaveAccruedOf' : 'webLeaveOf', { n: formatNumber(total, lang) })
            : t('webLeaveDaysWord')}
        </span>
      </span>
      {total > 0 && (
        <span className="bg-sunken h-1.5 overflow-hidden rounded-full" aria-hidden>
          <span className="bg-brand block h-full rounded-full" style={{ width: `${pct}%` }} />
        </span>
      )}
    </li>
  )
}
