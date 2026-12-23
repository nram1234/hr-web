import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { EmptyState, QueryState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatDateShort, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useApprovedLeaves, useHrCancelLeave, useLeaveTypes, type QueueRequest } from './api'

/** Approved leaves of a month; HR can cancel one at any time, with a reason (D25). */
export function ApprovedLeaves({ thisMonth }: { thisMonth: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const [month, setMonth] = useState(thisMonth)
  const [target, setTarget] = useState<QueueRequest | null>(null)
  const q = useApprovedLeaves(month)
  const types = useLeaveTypes()
  const cancel = useHrCancelLeave()

  const nameOf = (r: QueueRequest) => {
    const who = q.data?.people.get(r.employee_id)
    return pick(lang, who?.full_name_ar, who?.full_name_en) || '—'
  }
  const typeOf = (r: QueueRequest) => {
    const ty = types.data?.find((x) => x.id === r.leave_type_id)
    return ty ? pick(lang, ty.name_ar, ty.name_en) : '—'
  }
  const dates = (r: QueueRequest) =>
    r.start_date === r.end_date
      ? formatDateShort(r.start_date, lang)
      : `${formatDateShort(r.start_date, lang)} – ${formatDateShort(r.end_date, lang)}`

  return (
    <Card title={t('leavesApprovedTitle')} actions={<MonthSwitcher month={month} onChange={setMonth} />}>
      <QueryState query={q}>
        {(data) =>
          data.requests.length === 0 ? (
            <EmptyState title={t('leavesApprovedEmpty')} />
          ) : (
            <ul aria-label={t('leavesApprovedTitle')} className="divide-bd flex flex-col divide-y">
              {data.requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <b className="font-semibold">{nameOf(r)}</b>
                    <span className="text-tx2 text-[13px]">
                      {t('leavesTypeDays', {
                        type: typeOf(r),
                        n: formatNumber(Number(r.working_days), lang, { maximumFractionDigits: 2 }),
                      })}{' '}
                      · {dates(r)}
                    </span>
                  </span>
                  {data.cancellable.has(r.id) && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={t('leavesCancelFor', { name: nameOf(r) })}
                      onClick={() => setTarget(r)}
                    >
                      {t('webLeaveCancelApproved')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
      <ConfirmDialog
        key={target?.id ?? 'none'}
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        title={target ? t('leavesCancelTitle', { name: nameOf(target) }) : ''}
        body={target ? t('leavesCancelBody', { type: typeOf(target), dates: dates(target) }) : undefined}
        confirmLabel={t('webLeaveCancelApproved')}
        note="required"
        danger
        onConfirm={async (reason) => {
          try {
            await cancel.mutateAsync({ id: target!.id, reason })
            toast.success(t('leavesCancelDone'))
          } catch (e) {
            toast.error(t(toAppError(e).key))
          }
        }}
      />
    </Card>
  )
}
