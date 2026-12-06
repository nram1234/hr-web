import { useTranslation } from 'react-i18next'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import type { Payslip } from './api'
import { money, payslipLines } from './logic'

/** Payslip breakdown: earnings, deductions, adjustment, net. */
export function PayslipView({ p }: { p: Payslip }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  return (
    <div className="flex flex-col gap-3">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('payPayslip')}</caption>
        <tbody className="divide-bd divide-y">
          {payslipLines(p, t, lang).map((l) => (
            <tr key={l.label}>
              <th scope="row" className="text-tx2 py-2 text-start font-normal">
                {l.label}
              </th>
              <td className={cn('num py-2 text-end', l.sign < 0 && l.amount ? 'text-absent-tx' : 'text-tx')}>
                {l.sign < 0 && l.amount ? '−' : ''}
                {money(l.amount, lang)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-bd border-t-2">
            <th scope="row" className="py-3 text-start font-semibold">
              {t('payNet')}
            </th>
            <td className="num font-display py-3 text-end text-lg font-semibold">
              {money(p.net, lang)} <span className="text-tx2 text-xs">{p.currency}</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
