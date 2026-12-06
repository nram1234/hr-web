import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { Card } from '@/components/PageHeader'
import { StatusChip } from '@/components/StatusChip'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useCycleActions, useCyclePeople, type Cycle, type CyclePerson, type Progress } from './api'
import { BAND, pct } from './logic'

export function ManagersCard({ p, canRemind }: { p: Progress; canRemind: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const { remind } = useCycleActions()
  const open = p.cycle.stage === 'self' || p.cycle.stage === 'manager'
  const pending = p.managers.filter((m) => m.done < m.team)
  const doRemind = async (manager?: string) => {
    try {
      const n = await remind.mutateAsync({ cycle: p.cycle.id, manager })
      toast.success(t('evReminded', { n }))
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  return (
    <Card
      title={t('evMgrTitle')}
      actions={
        canRemind &&
        open &&
        pending.length > 1 && (
          <Button variant="outline" size="sm" disabled={remind.isPending} onClick={() => void doRemind()}>
            {t('evRemindAll')}
          </Button>
        )
      }
    >
      {p.managers.length === 0 ? (
        <EmptyState title={t('evMgrEmpty')} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-tx2 text-xs">
              <tr className="border-bd border-b">
                <th className="py-2.5 text-start font-medium">{t('evMgrColManager')}</th>
                <th className="py-2.5 text-start font-medium">{t('evMgrColTeam')}</th>
                <th className="py-2.5 text-start font-medium">{t('evMgrColDone')}</th>
                <th className="py-2.5 text-start font-medium">{t('evMgrColAvg')}</th>
                <th className="w-28" />
              </tr>
            </thead>
            <tbody className="divide-bd divide-y">
              {p.managers.map((m) => {
                const done = m.done >= m.team
                return (
                  <tr key={m.manager_id}>
                    <td className="py-3 font-semibold">{pick(lang, m.name_ar, m.name_en)}</td>
                    <td className="text-tx2 py-3">
                      {t('evMgrTeam', {
                        dept: pick(lang, m.department_ar, m.department_en) || '—',
                        n: formatNumber(m.team, lang),
                      })}
                    </td>
                    <td className="py-3">
                      <div className="flex min-w-36 items-center gap-2">
                        <span className="num w-12 text-xs">
                          {formatNumber(m.done, lang)} / {formatNumber(m.team, lang)}
                        </span>
                        <div
                          className="bg-sunken rounded-pill h-1.5 flex-1 overflow-hidden"
                          role="meter"
                          aria-label={pick(lang, m.name_ar, m.name_en)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={pct(m.done, m.team)}
                        >
                          <div
                            className={m.overdue ? 'bg-late h-full' : 'bg-brand h-full'}
                            style={{ width: `${pct(m.done, m.team)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="num py-3">{m.average === null ? '—' : formatNumber(Number(m.average), lang)}</td>
                    <td className="py-3 text-end">
                      {done ? (
                        <StatusChip tone="ok" label={t('evMgrDone')} size="sm" />
                      ) : canRemind && open ? (
                        <Button
                          variant={m.overdue ? 'primary' : 'outline'}
                          size="sm"
                          disabled={remind.isPending}
                          onClick={() => void doRemind(m.manager_id)}
                        >
                          {t('evRemind')}
                        </Button>
                      ) : m.overdue ? (
                        <StatusChip tone="late" label={t('evOverdue')} size="sm" />
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function PeopleCard({ cycle, canCalibrate }: { cycle: Cycle; canCalibrate: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const people = useCyclePeople(cycle.id)
  const [editing, setEditing] = useState<CyclePerson | null>(null)
  const num = (v: number | null) => (v === null ? '—' : formatNumber(v, lang, { maximumFractionDigits: 1 }))
  return (
    <Card title={t('evPeopleTitle')}>
      {people.isPending ? (
        <LoadingBlock />
      ) : people.error ? (
        <ErrorState error={people.error} onRetry={() => void people.refetch()} />
      ) : (people.data ?? []).length === 0 ? (
        <EmptyState />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-tx2 text-xs">
              <tr className="border-bd border-b">
                <th className="py-2.5 text-start font-medium">{t('evColEmployee')}</th>
                <th className="py-2.5 text-start font-medium">{t('evColDepartment')}</th>
                <th className="py-2.5 text-start font-medium">{t('evColSelf')}</th>
                <th className="py-2.5 text-start font-medium">{t('evColManager')}</th>
                <th className="py-2.5 text-start font-medium">{t('evColFinal')}</th>
                <th className="py-2.5 text-start font-medium">{t('evColBand')}</th>
                {canCalibrate && <th className="w-24" />}
              </tr>
            </thead>
            <tbody className="divide-bd divide-y">
              {people.data!.map((r) => {
                const band = r.band ? BAND[r.band] : undefined
                return (
                  <tr key={r.employee_id}>
                    <td className="py-2.5">
                      <div className="flex flex-col">
                        <b className="font-semibold">{pick(lang, r.full_name_ar, r.full_name_en)}</b>
                        <span className="text-tx3 text-xs">{pick(lang, r.manager_name_ar, r.manager_name_en)}</span>
                      </div>
                    </td>
                    <td className="text-tx2 py-2.5">{pick(lang, r.department_ar, r.department_en) || '—'}</td>
                    <td className="num py-2.5">{num(r.self_total)}</td>
                    <td className="num py-2.5">{num(r.manager_total)}</td>
                    <td className="py-2.5">
                      <div className="flex flex-col">
                        <b className="num">{r.final_total === null ? t('evNoResult') : num(r.final_total)}</b>
                        {r.calibrated_from !== null && (
                          <span className="text-tx3 text-xs">
                            {t('evCalibrated', { from: num(r.calibrated_from) })}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5">
                      {band ? <StatusChip tone={band.tone} label={t(band.key)} size="sm" /> : '—'}
                    </td>
                    {canCalibrate && (
                      <td className="py-2.5 text-end">
                        <Button variant="outline" size="sm" onClick={() => setEditing(r)}>
                          {t('evCalibrate')}
                        </Button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing && <CalibrateDialog cycle={cycle} person={editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function CalibrateDialog({ cycle, person, onClose }: { cycle: Cycle; person: CyclePerson; onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const { calibrate } = useCycleActions()
  const [total, setTotal] = useState(String(person.final_total ?? person.manager_total ?? ''))
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const name = pick(lang, person.full_name_ar, person.full_name_en)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const v = Number(total)
    if (!total.trim() || !Number.isFinite(v) || v < 0 || v > 100) return setError(t('errInvalidTotal'))
    try {
      await calibrate.mutateAsync({ cycle: cycle.id, employee: person.employee_id, total: v, note: note.trim() })
      toast.success(t('commonSaved'))
      onClose()
    } catch (err) {
      setError(t(toAppError(err).key))
    }
  }
  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={t('evCalibrateTitle', { name })}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <Field label={t('evCalibrateTotal')} error={error ?? undefined}>
          <Input type="number" min={0} max={100} step="0.5" value={total} onChange={(e) => setTotal(e.target.value)} />
        </Field>
        <Field label={t('evCalibrateNote')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={calibrate.isPending}>
            {t('commonSave')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
