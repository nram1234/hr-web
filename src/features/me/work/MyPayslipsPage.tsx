import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, PageHeader } from '@/components/PageHeader'
import { KpiTile } from '@/components/KpiTile'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { useMe } from '@/features/session/useMe'
import { useMyCompensation, useMyPayslips } from '@/features/payroll/api'
import { allowancesOf, currentCompensation, money } from '@/features/payroll/logic'
import { PayslipView } from '@/features/payroll/PayslipView'
import { formatMonth, localDateKey } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'

/** Employee: own pay in effect + payslips of published runs (RLS hides drafts and other people). */
export default function MyPayslipsPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const tz = useMe().data?.tenant?.timezone ?? 'Africa/Cairo'
  const today = localDateKey(new Date(), tz)
  const slips = useMyPayslips()
  const comp = useMyCompensation()
  const [sel, setSel] = useState<string | null>(null)

  if (slips.isPending || comp.isPending) return <LoadingBlock />
  if (slips.error || comp.error)
    return <ErrorState error={slips.error ?? comp.error} onRetry={() => void (slips.refetch(), comp.refetch())} />
  const c = comp.data ? [...currentCompensation(comp.data, today).values()][0] : undefined
  const list = slips.data ?? []
  const current = list.find((p) => p.id === sel) ?? list[0]

  return (
    <>
      <PageHeader title={t('mePayTitle')} subtitle={t('mePaySubtitle')} />
      {c && (
        <div className="grid gap-3 sm:grid-cols-3">
          <KpiTile label={t('payColBase')} value={`${money(c.base_salary, lang)} ${c.currency}`} />
          <KpiTile label={t('payColAllowances')} value={`${money(allowancesOf(c), lang)} ${c.currency}`} />
          <KpiTile label={t('payColTotal')} value={`${money(c.base_salary + allowancesOf(c), lang)} ${c.currency}`} />
        </div>
      )}
      {list.length === 0 ? (
        <Card>
          <EmptyState title={t('mePayNone')} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <Card title={t('mePayMonths')}>
            <ul className="flex flex-col gap-1" aria-label={t('mePayMonths')}>
              {list.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-current={current?.id === p.id}
                    onClick={() => setSel(p.id)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-3 py-2 text-start text-sm',
                      current?.id === p.id ? 'bg-tint text-brand font-semibold' : 'hover:bg-tint',
                    )}
                  >
                    <span>{formatMonth(p.period_month.slice(0, 7), lang)}</span>
                    <span className="num text-tx2">{money(p.net, lang)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {current && (
            <Card title={t('mePaySlipOf', { month: formatMonth(current.period_month.slice(0, 7), lang) })}>
              <PayslipView p={current} />
            </Card>
          )}
        </div>
      )}
    </>
  )
}
