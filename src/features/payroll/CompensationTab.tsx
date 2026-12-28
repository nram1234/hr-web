import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { Card } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDirectory, type Person } from '@/features/org/useDirectory'
import { useOrgFilters } from '@/features/org/useOrg'
import { useSession } from '@/features/auth/AuthProvider'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatDateShort } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useAddCompensation, useCompensation, type Compensation } from './api'
import { allowancesOf, currentCompensation, MAX_AMOUNT, money } from './logic'

/** HR: current pay per employee (latest effective record) + history and new records. */
export function CompensationTab({
  today,
  onlyMissing,
  onOnlyMissing,
}: {
  today: string
  onlyMissing: boolean
  onOnlyMissing: (v: boolean) => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const me = useSession().employeeId
  const comp = useCompensation()
  const dir = useDirectory()
  const org = useOrgFilters()
  const [dept, setDept] = useState('')
  const [open, setOpen] = useState<Person | null>(null)
  if (comp.isPending || dir.isPending) return <LoadingBlock />
  if (comp.error || dir.error)
    return <ErrorState error={comp.error ?? dir.error} onRetry={() => void (comp.refetch(), dir.refetch())} />
  const current = currentCompensation(comp.data ?? [], today)
  const all = (dir.data?.people ?? []).filter((p) => p.status !== 'terminated' && (!dept || p.department_id === dept))
  const without = all.filter((p) => !current.has(p.id))
  const missing = without.length
  // once the last one is set, the whole list comes back
  const people = onlyMissing && missing > 0 ? without : all
  const deptName = (id: string | null) => {
    const d = org.data?.departments.find((x) => x.id === id)
    return d ? pick(lang, d.name_ar, d.name_en) : '—'
  }

  return (
    <Card
      title={t('payCompTitle')}
      actions={
        <Select aria-label={t('repColDepartment')} value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">{t('commonAllDepartments')}</option>
          {(org.data?.departments ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {pick(lang, d.name_ar, d.name_en)}
            </option>
          ))}
        </Select>
      }
    >
      {missing > 0 && (
        <div className="rounded-card bg-late-bg text-late-tx flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <p role="status">{t('payMissingComp', { n: missing })}</p>
          <button
            type="button"
            aria-pressed={onlyMissing}
            onClick={() => onOnlyMissing(!onlyMissing)}
            className="font-medium underline"
          >
            {t(onlyMissing ? 'webMissingPayAll' : 'webMissingPayOnly')}
          </button>
        </div>
      )}
      {people.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm" aria-label={t('payCompTitle')}>
            <thead className="text-tx2 text-xs">
              <tr className="border-bd border-b">
                <th className="py-2.5 text-start font-medium">{t('repColEmployee')}</th>
                <th className="py-2.5 text-start font-medium">{t('repColDepartment')}</th>
                <th className="py-2.5 text-start font-medium">{t('payColBase')}</th>
                <th className="py-2.5 text-start font-medium">{t('payColAllowances')}</th>
                <th className="py-2.5 text-start font-medium">{t('payColTotal')}</th>
                <th className="py-2.5 text-start font-medium">{t('payColSince')}</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody className="divide-bd divide-y">
              {people.map((p) => {
                const c = current.get(p.id)
                return (
                  <tr key={p.id}>
                    <td className="py-2.5">
                      <div className="flex flex-col">
                        <b className="font-semibold">{pick(lang, p.full_name_ar, p.full_name_en)}</b>
                        <span className="text-tx3 text-xs">{p.job_title ?? ''}</span>
                      </div>
                    </td>
                    <td className="text-tx2 py-2.5">{deptName(p.department_id)}</td>
                    <td className="num py-2.5">{c ? money(c.base_salary, lang) : '—'}</td>
                    <td className="num py-2.5">{c ? money(allowancesOf(c), lang) : '—'}</td>
                    <td className="num py-2.5 font-semibold">
                      {c ? (
                        `${money(c.base_salary + allowancesOf(c), lang)} ${c.currency}`
                      ) : (
                        <span className="text-late-tx">{t('payNoComp')}</span>
                      )}
                    </td>
                    <td className="text-tx2 py-2.5">{c ? formatDateShort(c.effective_from, lang) : '—'}</td>
                    <td className="py-2.5 text-end">
                      <Button variant="outline" size="sm" onClick={() => setOpen(p)}>
                        {p.id === me ? t('payViewComp') : c ? t('payEditComp') : t('paySetComp')}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <CompensationDialog
          person={open}
          history={(comp.data ?? []).filter((c) => c.employee_id === open.id)}
          today={today}
          own={open.id === me}
          onClose={() => setOpen(null)}
        />
      )}
    </Card>
  )
}

function CompensationDialog({
  person,
  history,
  today,
  own,
  onClose,
}: {
  person: Person
  history: Compensation[]
  today: string
  own: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const add = useAddCompensation()
  const last = history[0]
  const [f, setF] = useState({
    effective_from: today.slice(0, 8) + '01',
    base_salary: last ? String(last.base_salary) : '',
    housing_allowance: last ? String(last.housing_allowance) : '0',
    transport_allowance: last ? String(last.transport_allowance) : '0',
    other_allowance: last ? String(last.other_allowance) : '0',
    currency: last?.currency ?? 'EGP',
    note: '',
  })
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }))
  const name = pick(lang, person.full_name_ar, person.full_name_en)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const nums = [f.base_salary, f.housing_allowance, f.transport_allowance, f.other_allowance].map((v) =>
      Number(v || 0),
    )
    if (!f.base_salary.trim() || nums.some((v) => !Number.isFinite(v) || v < 0)) return setError(t('errInvalidAmount'))
    if (nums.some((v) => v > MAX_AMOUNT)) return setError(t('errNumberTooLarge'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.effective_from)) return setError(t('errInvalidRequest'))
    if (history.some((h) => h.effective_from === f.effective_from)) return setError(t('payErrSameDate'))
    try {
      await add.mutateAsync({
        employee_id: person.id,
        effective_from: f.effective_from,
        base_salary: nums[0]!,
        housing_allowance: nums[1]!,
        transport_allowance: nums[2]!,
        other_allowance: nums[3]!,
        currency: f.currency.trim().toUpperCase() || 'EGP',
        note: f.note.trim() || null,
      })
      toast.success(t('commonSaved'))
      onClose()
    } catch (err) {
      setError(t(toAppError(err).key))
    }
  }

  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={t('payCompDialog', { name })} wide>
      {history.length > 0 && (
        <table className="w-full text-sm" aria-label={t('payHistory')}>
          <thead className="text-tx2 text-xs">
            <tr>
              <th className="py-2 text-start font-medium">{t('payColSince')}</th>
              <th className="py-2 text-start font-medium">{t('payColBase')}</th>
              <th className="py-2 text-start font-medium">{t('payColAllowances')}</th>
              <th className="py-2 text-start font-medium">{t('commonNote')}</th>
            </tr>
          </thead>
          <tbody className="divide-bd divide-y">
            {history.map((h) => (
              <tr key={h.id}>
                <td className="py-2">{formatDateShort(h.effective_from, lang)}</td>
                <td className="num py-2">{money(h.base_salary, lang)}</td>
                <td className="num py-2">{money(allowancesOf(h), lang)}</td>
                <td className="text-tx2 py-2">{h.note ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {own ? (
        <p className="text-tx2 text-sm">{t('errOwnPay')}</p>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
          <h3 className="font-display text-base font-semibold">{t('payNewRecord')}</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('payFieldEffective')} hint={t('payEffectiveHint')}>
              <Input type="date" value={f.effective_from} onChange={(e) => set('effective_from')(e.target.value)} />
            </Field>
            <Field label={t('payColBase')}>
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                value={f.base_salary}
                onChange={(e) => set('base_salary')(e.target.value)}
              />
            </Field>
            <Field label={t('payFieldCurrency')}>
              <Input value={f.currency} maxLength={3} onChange={(e) => set('currency')(e.target.value)} />
            </Field>
            <Field label={t('payFieldHousing')}>
              <Input
                type="number"
                min={0}
                value={f.housing_allowance}
                onChange={(e) => set('housing_allowance')(e.target.value)}
              />
            </Field>
            <Field label={t('payFieldTransport')}>
              <Input
                type="number"
                min={0}
                value={f.transport_allowance}
                onChange={(e) => set('transport_allowance')(e.target.value)}
              />
            </Field>
            <Field label={t('payFieldOther')}>
              <Input
                type="number"
                min={0}
                value={f.other_allowance}
                onChange={(e) => set('other_allowance')(e.target.value)}
              />
            </Field>
          </div>
          <Field label={t('commonNote')}>
            <Input value={f.note} onChange={(e) => set('note')(e.target.value)} placeholder={t('payNotePlaceholder')} />
          </Field>
          {error && (
            <p role="alert" className="text-absent-tx text-sm">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('commonCancel')}
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {t('commonSave')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
