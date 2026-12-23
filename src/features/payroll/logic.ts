import type { TFunction } from 'i18next'
import type { Tone } from '@/components/StatusChip'
import { formatNumber } from '@/lib/format'
import type { Lang } from '@/lib/preferences'
import type { Compensation, Payslip } from './api'

export const RUN_STATUS: Record<string, { tone: Tone; key: string }> = {
  draft: { tone: 'late', key: 'payStatus_draft' },
  approved: { tone: 'brand', key: 'payStatus_approved' },
  published: { tone: 'ok', key: 'payStatus_published' },
}

export const deductionsOf = (p: Pick<Payslip, 'absence_deduction' | 'late_deduction' | 'unpaid_leave_deduction'>) =>
  Math.round((p.absence_deduction + p.late_deduction + p.unpaid_leave_deduction) * 100) / 100

export const allowancesOf = (c: Pick<Compensation, 'housing_allowance' | 'transport_allowance' | 'other_allowance'>) =>
  c.housing_allowance + c.transport_allowance + c.other_allowance

export interface Totals {
  people: number
  gross: number
  overtime: number
  deductions: number
  adjustments: number
  net: number
}
function totals(ps: Payslip[]): Totals {
  const r2 = (v: number) => Math.round(v * 100) / 100
  return {
    people: ps.length,
    gross: r2(ps.reduce((s, p) => s + p.gross, 0)),
    overtime: r2(ps.reduce((s, p) => s + p.overtime_pay, 0)),
    deductions: r2(ps.reduce((s, p) => s + deductionsOf(p), 0)),
    adjustments: r2(ps.reduce((s, p) => s + p.adjustments, 0)),
    net: r2(ps.reduce((s, p) => s + p.net, 0)),
  }
}

/** Group by currency, the most used one first. Amounts in different currencies are never added up. */
export function byCurrency<T extends { currency: string }>(rows: T[], count: (r: T) => number = () => 1) {
  const m = new Map<string, T[]>()
  for (const r of rows) m.set(r.currency, [...(m.get(r.currency) ?? []), r])
  const size = (rs: T[]) => rs.reduce((s, r) => s + count(r), 0)
  return [...m]
    .map(([currency, rows]) => ({ currency, rows }))
    .sort((a, b) => size(b.rows) - size(a.rows) || a.currency.localeCompare(b.currency))
}

export const totalsByCurrency = (ps: Payslip[]) =>
  byCurrency(ps).map(({ currency, rows }) => ({ currency, ...totals(rows) }))

/** Latest compensation in effect on `date` per employee (history ordered newest first or not). */
export function currentCompensation(rows: Compensation[], date: string): Map<string, Compensation> {
  const out = new Map<string, Compensation>()
  for (const c of [...rows].sort((a, b) => b.effective_from.localeCompare(a.effective_from))) {
    if (c.effective_from <= date && !out.has(c.employee_id)) out.set(c.employee_id, c)
  }
  return out
}

/** numeric(12,2) in the database. */
export const MAX_AMOUNT = 9_999_999_999.99

export const money = (v: number, lang: Lang) =>
  formatNumber(v, lang, { minimumFractionDigits: 0, maximumFractionDigits: 2 })

/** Payslip lines for the detail view / employee payslip (label key, amount, sign). */
export function payslipLines(p: Payslip, t: TFunction, lang: Lang) {
  const h = (m: number) => formatNumber(Math.round((m / 60) * 10) / 10, lang)
  return [
    { label: t('payLineBase'), amount: p.base_salary, sign: 1 },
    { label: t('payLineAllowances'), amount: p.allowances, sign: 1 },
    { label: t('payLineOvertime', { h: h(p.overtime_minutes) }), amount: p.overtime_pay, sign: 1 },
    { label: t('payLineAbsence', { d: formatNumber(p.absent_days, lang) }), amount: p.absence_deduction, sign: -1 },
    { label: t('payLineLate', { m: formatNumber(p.late_minutes, lang) }), amount: p.late_deduction, sign: -1 },
    {
      label: t('payLineUnpaid', { d: formatNumber(p.unpaid_leave_days, lang) }),
      amount: p.unpaid_leave_deduction,
      sign: -1,
    },
    ...(p.adjustments
      ? [
          {
            label: p.adjustment_note ? `${t('payLineAdjustment')} · ${p.adjustment_note}` : t('payLineAdjustment'),
            amount: Math.abs(p.adjustments),
            sign: p.adjustments > 0 ? 1 : -1,
          },
        ]
      : []),
  ].filter((l) => l.amount !== 0 || l.sign === 1)
}
