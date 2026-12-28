import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Download } from 'lucide-react'
import { ConfirmDialog, Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { KpiTile } from '@/components/KpiTile'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { Card, PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Select'
import { StatusChip } from '@/components/StatusChip'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSession } from '@/features/auth/AuthProvider'
import { useDirectory, useFormerPeople } from '@/features/org/useDirectory'
import { useOrgFilters } from '@/features/org/useOrg'
import { pick, useTenantTimezone } from '@/features/session/useMe'
import { isHr } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { formatDateShort, formatMonth, formatNumber, localDateKey, monthParam } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { downloadXlsx } from '@/lib/xlsx'
import { useDepartmentTotals, usePayrollActions, usePayrollRun, type DeptTotal, type Payslip, type Run } from './api'
import { CompensationTab } from './CompensationTab'
import { byCurrency, deductionsOf, MAX_AMOUNT, money, RUN_STATUS, totalsByCurrency } from './logic'
import { PayslipView } from './PayslipView'

type Tab = 'run' | 'departments' | 'compensation'

/** المرتبات — HR: compensation + monthly run (generate, adjust, approve, publish, Excel). Executive: department totals only. */
export default function PayrollPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const hr = isHr(session)
  const tz = useTenantTimezone()
  const today = localDateKey(new Date(), tz)
  const thisMonth = today.slice(0, 7)
  const [params, setParams] = useSearchParams()
  const month = monthParam(params.get('month'), thisMonth)
  const rawTab = params.get('tab')
  const tab: Tab = hr ? (rawTab === 'departments' || rawTab === 'compensation' ? rawTab : 'run') : 'departments'
  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  return (
    <>
      <PageHeader
        title={t('payTitle')}
        subtitle={
          hr
            ? t('paySubtitleHr', { month: formatMonth(month, lang) })
            : t('paySubtitleExec', { month: formatMonth(month, lang) })
        }
        actions={
          tab !== 'compensation' && (
            <MonthSwitcher month={month} max={thisMonth} onChange={(m) => go({ month: m === thisMonth ? null : m })} />
          )
        }
      />
      {hr && (
        <Segmented<Tab>
          label={t('payTitle')}
          value={tab}
          onChange={(v) => go({ tab: v === 'run' ? null : v, missing: null })}
          options={[
            { value: 'run', label: t('payTabRun') },
            { value: 'departments', label: t('payTabDepartments') },
            { value: 'compensation', label: t('payTabCompensation') },
          ]}
        />
      )}
      {tab === 'run' && <RunTab month={month} />}
      {tab === 'departments' && <DepartmentsTab month={month} />}
      {tab === 'compensation' && (
        <CompensationTab
          today={today}
          onlyMissing={params.get('missing') === '1'}
          onOnlyMissing={(v) => go({ missing: v ? '1' : null })}
        />
      )}
    </>
  )
}

function RunTab({ month }: { month: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = usePayrollRun(month)
  const dir = useDirectory()
  const org = useOrgFilters()
  const tz = useTenantTimezone()
  const { generate, setStatus } = usePayrollActions()
  const [confirm, setConfirm] = useState<'approved' | 'draft' | 'published' | null>(null)
  const [open, setOpen] = useState<Payslip | null>(null)
  const [missing, setMissing] = useState<number | null>(null)
  const former = useFormerPeople(
    dir.data
      ? [
          ...(q.data?.payslips ?? []).map((p) => p.employee_id),
          ...(q.data?.reopenings ?? []).flatMap((o) => o.reopened_by ?? []),
        ].filter((id) => !dir.data.byId.has(id))
      : [],
  )

  if (q.isPending) return <LoadingBlock rows={6} />
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  const { run, payslips, reopenings } = q.data
  const sums = totalsByCurrency(payslips)
  const mixed = sums.length > 1
  const reopening = run?.status === 'published' && confirm === 'draft' // D27: needs a reason
  const name = (id: string) => {
    const p = dir.data?.byId.get(id) ?? former.data?.get(id)
    return pick(lang, p?.full_name_ar, p?.full_name_en) || '—'
  }
  const dept = (id: string | null) => {
    const d = org.data?.departments.find((x) => x.id === id)
    return d ? pick(lang, d.name_ar, d.name_en) : '—'
  }
  const rows = [...payslips].sort(
    (a, b) =>
      dept(a.department_id).localeCompare(dept(b.department_id)) ||
      name(a.employee_id).localeCompare(name(b.employee_id)),
  )

  const doGenerate = async () => {
    try {
      const r = await generate.mutateAsync(month)
      setMissing(r.missing_compensation.length)
      toast.success(t('payGenerated', { n: r.payslips }))
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  const doStatus = async (status: 'approved' | 'draft' | 'published', reason: string) => {
    try {
      await setStatus.mutateAsync({ run: run!.id, status, reason })
      toast.success(t(`payDone_${status}`))
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  const exportExcel = () =>
    void downloadXlsx(
      `payroll-${month}.xlsx`,
      [
        {
          name: t('payTabRun'),
          rows: [
            [
              t('repColEmployee'),
              t('repColDepartment'),
              t('payColBase'),
              t('payColAllowances'),
              t('repColGross'),
              t('repColOvertimePay'),
              t('payColAbsence'),
              t('payColLate'),
              t('payColUnpaid'),
              t('repColAdjustments'),
              t('commonNote'),
              t('repColNet'),
              t('payFieldCurrency'),
            ],
            ...rows.map((p) => [
              name(p.employee_id),
              dept(p.department_id),
              p.base_salary,
              p.allowances,
              p.gross,
              p.overtime_pay,
              p.absence_deduction,
              p.late_deduction,
              p.unpaid_leave_deduction,
              p.adjustments,
              p.adjustment_note ?? '',
              p.net,
              p.currency,
            ]),
          ],
        },
      ],
      lang,
    )

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {run ? (
          <StatusChip tone={RUN_STATUS[run.status]!.tone} label={t(RUN_STATUS[run.status]!.key)} />
        ) : (
          <StatusChip tone="holiday" label={t('payNoRun')} />
        )}
        <span className="flex-1" />
        {(!run || run.status === 'draft') && (
          <Button variant={run ? 'outline' : 'primary'} disabled={generate.isPending} onClick={() => void doGenerate()}>
            {run ? t('payRegenerate') : t('payGenerate')}
          </Button>
        )}
        {run?.status === 'draft' && payslips.length > 0 && (
          <Button onClick={() => setConfirm('approved')}>{t('payApprove')}</Button>
        )}
        {run?.status === 'approved' && (
          <>
            <Button variant="outline" onClick={() => setConfirm('draft')}>
              {t('payReopen')}
            </Button>
            <Button onClick={() => setConfirm('published')}>{t('payPublish')}</Button>
          </>
        )}
        {run?.status === 'published' && (
          <Button variant="outline" onClick={() => setConfirm('draft')}>
            {t('payReopenPublished')}
          </Button>
        )}
        {payslips.length > 0 && (
          <Button variant="outline" onClick={exportExcel}>
            <Download aria-hidden />
            {t('commonExportExcel')}
          </Button>
        )}
      </div>
      {missing !== null && missing > 0 && (
        <p role="status" className="rounded-card bg-late-bg text-late-tx p-3 text-sm">
          {t('payMissingComp', { n: missing })}
        </p>
      )}
      {reopenings.length > 0 && (
        <Card title={t('payReopenings')}>
          <ul className="divide-bd divide-y text-sm" aria-label={t('payReopenings')}>
            {reopenings.map((o) => (
              <li key={o.id} className="flex flex-col gap-0.5 py-2.5">
                <span className="break-words">{o.reason}</span>
                <span className="text-tx3 text-xs">
                  {formatDateShort(o.reopened_at, lang, tz)}
                  {o.reopened_by && ` · ${name(o.reopened_by)}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {sums.length === 0 && <Kpis sum={NO_TOTALS} currency={run?.currency ?? 'EGP'} />}
      {sums.map((s) => (
        <Kpis key={s.currency} sum={s} currency={s.currency} />
      ))}
      <Card title={t('payRunTitle', { month: formatMonth(month, lang) })}>
        {!run ? (
          <EmptyState title={t('payNoRun')} body={t('payNoRunBody')} />
        ) : payslips.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full min-w-[820px] text-sm"
              aria-label={t('payRunTitle', { month: formatMonth(month, lang) })}
            >
              <thead className="text-tx2 text-xs">
                <tr className="border-bd border-b">
                  <th className="py-2.5 text-start font-medium">{t('repColEmployee')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColDepartment')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColGross')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColOvertimePay')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColDeductions')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColAdjustments')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColNet')}</th>
                </tr>
              </thead>
              <tbody className="divide-bd divide-y">
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-sunken/60 cursor-pointer" onClick={() => setOpen(p)}>
                    <td className="py-2.5">
                      <button type="button" className="text-start font-semibold">
                        {name(p.employee_id)}
                      </button>
                    </td>
                    <td className="text-tx2 py-2.5">{dept(p.department_id)}</td>
                    <td className="num py-2.5">{money(p.gross, lang)}</td>
                    <td className="num py-2.5">{p.overtime_pay ? money(p.overtime_pay, lang) : '—'}</td>
                    <td className="num text-absent-tx py-2.5">
                      {deductionsOf(p) ? `−${money(deductionsOf(p), lang)}` : '—'}
                    </td>
                    <td className="num py-2.5">
                      {p.adjustments ? `${p.adjustments > 0 ? '+' : '−'}${money(Math.abs(p.adjustments), lang)}` : '—'}
                    </td>
                    <td className="num py-2.5 font-semibold">
                      {money(p.net, lang)}
                      {mixed && ` ${p.currency}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {open && run && <PayslipDialog run={run} p={open} name={name(open.employee_id)} onClose={() => setOpen(null)} />}
      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && setConfirm(null)}
          title={t(`payConfirm_${confirm}`)}
          body={t(reopening ? 'payConfirmBody_reopen' : `payConfirmBody_${confirm}`, {
            n: payslips.length,
            net: sums.map((s) => `${money(s.net, lang)} ${s.currency}`).join(' + '),
          })}
          note={reopening ? 'required' : 'none'}
          noteLabel={t('commonReason')}
          onConfirm={(reason) => doStatus(confirm, reason)}
        />
      )}
    </>
  )
}

const NO_TOTALS = { people: 0, gross: 0, overtime: 0, deductions: 0, net: 0 }

function Kpis({
  sum,
  currency,
}: {
  sum: { people: number; gross: number; overtime: number; deductions: number; net: number }
  currency: string
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiTile
        label={t('payKpiGross')}
        value={money(Math.round(sum.gross), lang)}
        sub={t('payKpiPeople', { n: formatNumber(sum.people, lang), cur: currency })}
      />
      <KpiTile label={t('payKpiOvertime')} value={money(Math.round(sum.overtime), lang)} sub={currency} />
      <KpiTile
        label={t('payKpiDeductions')}
        value={money(Math.round(sum.deductions), lang)}
        sub={currency}
        tone={sum.deductions ? 'absent' : undefined}
      />
      <KpiTile label={t('payKpiNet')} value={money(Math.round(sum.net), lang)} sub={currency} tone="ok" />
    </div>
  )
}

function PayslipDialog({ run, p, name, onClose }: { run: Run; p: Payslip; name: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const { adjust } = usePayrollActions()
  const own = useSession().employeeId === p.employee_id
  const [amount, setAmount] = useState(p.adjustments ? String(p.adjustments) : '')
  const [note, setNote] = useState(p.adjustment_note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [accepted, setAccepted] = useState<number | null>(null) // the negative net HR was warned about
  const v = Number(amount || 0)
  const net = Math.round((p.net - p.adjustments + v) * 100) / 100
  const negative = Number.isFinite(net) && net < 0
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!Number.isFinite(v)) return setError(t('errInvalidAmount'))
    if (v !== 0 && !note.trim()) return setError(t('errNoteRequired'))
    if (Math.abs(v) > MAX_AMOUNT) return setError(t('errNumberTooLarge'))
    setError(null)
    if (negative && accepted !== net) return setAccepted(net)
    try {
      await adjust.mutateAsync({ id: p.id, amount: v, note: note.trim() })
      toast.success(t('commonSaved'))
      onClose()
    } catch (err) {
      setError(t(toAppError(err).key))
    }
  }
  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={t('payPayslipOf', { name })}>
      <PayslipView p={p} />
      {run.status === 'draft' && own ? (
        <p className="text-tx2 text-sm">{t('errOwnPay')}</p>
      ) : run.status === 'draft' ? (
        <form onSubmit={(e) => void submit(e)} className="border-bd flex flex-col gap-3 border-t pt-4" noValidate>
          <h3 className="font-display text-base font-semibold">{t('payAdjustTitle')}</h3>
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <Field label={t('payAdjustAmount')} hint={t('payAdjustHint')}>
              <Input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label={t('commonReason')}>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          {v !== p.adjustments && Number.isFinite(net) && (
            <p className="text-tx2 text-sm">
              {t('payNetAfter')} <b className="num">{`${net < 0 ? '−' : ''}${money(Math.abs(net), lang)}`}</b>{' '}
              {p.currency}
            </p>
          )}
          {negative && accepted === net && (
            <p role="alert" className="rounded-card bg-absent-bg text-absent-tx p-3 text-sm">
              {t('payNegativeNet')}
            </p>
          )}
          {error && (
            <p role="alert" className="text-absent-tx text-sm">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('commonCancel')}
            </Button>
            <Button type="submit" disabled={adjust.isPending}>
              {negative && accepted === net ? t('paySaveNegative') : t('commonSave')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-tx3 text-xs">{t(run.status === 'published' ? 'payLockedPublished' : 'payLockedHint')}</p>
      )}
    </Modal>
  )
}

function DepartmentsTab({ month }: { month: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useDepartmentTotals(month)
  if (q.isPending) return <LoadingBlock rows={5} />
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  const rows = q.data ?? []
  const sums = byCurrency(rows, (r) => r.employees).map(({ currency, rows }) => ({
    currency,
    ...rows.reduce(
      (s, r: DeptTotal) => ({
        people: s.people + r.employees,
        gross: s.gross + r.gross,
        overtime: s.overtime + r.overtime_pay,
        deductions: s.deductions + r.deductions,
        net: s.net + r.net,
      }),
      NO_TOTALS,
    ),
  }))
  const mixed = sums.length > 1
  const share = (r: DeptTotal) => {
    const net = sums.find((s) => s.currency === r.currency)?.net
    return net ? `${formatNumber(Math.round((r.net * 100) / net), lang)}%` : '—'
  }
  return (
    <>
      {sums.map((s) => (
        <Kpis key={s.currency} sum={s} currency={s.currency} />
      ))}
      <Card
        title={t('payDeptTitle')}
        actions={
          rows[0] && (
            <StatusChip
              tone={RUN_STATUS[rows[0].run_status]?.tone ?? 'holiday'}
              label={t(RUN_STATUS[rows[0].run_status]?.key ?? 'payNoRun')}
              size="sm"
            />
          )
        }
      >
        {rows.length === 0 ? (
          <EmptyState title={t('repEmptySalaries')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm" aria-label={t('payDeptTitle')}>
              <thead className="text-tx2 text-xs">
                <tr className="border-bd border-b">
                  <th className="py-2.5 text-start font-medium">{t('repColDepartment')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColEmployees')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColGross')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColOvertimePay')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColDeductions')}</th>
                  <th className="py-2.5 text-start font-medium">{t('repColNet')}</th>
                  <th className="py-2.5 text-start font-medium">{t('payColShare')}</th>
                </tr>
              </thead>
              <tbody className="divide-bd divide-y">
                {rows.map((r) => (
                  <tr key={`${r.department_id ?? 'none'} ${r.currency}`}>
                    <td className="py-2.5 font-semibold">{pick(lang, r.name_ar, r.name_en) || t('repNoDepartment')}</td>
                    <td className="num py-2.5">{formatNumber(r.employees, lang)}</td>
                    <td className="num py-2.5">{money(r.gross, lang)}</td>
                    <td className="num py-2.5">{money(r.overtime_pay, lang)}</td>
                    <td className="num py-2.5">{money(r.deductions, lang)}</td>
                    <td className="num py-2.5 font-semibold">
                      {money(r.net, lang)}
                      {mixed && ` ${r.currency}`}
                    </td>
                    <td className="num text-tx2 py-2.5">
                      {share(r)}
                      {mixed && ` ${r.currency}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
