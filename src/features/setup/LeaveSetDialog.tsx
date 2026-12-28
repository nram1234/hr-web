import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/Alert'
import { Modal } from '@/components/ConfirmDialog'
import { QueryState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pick } from '@/features/session/useMe'
import { useLeaveTypesAdmin } from '@/features/settings/policies'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { daysOk, LEAVE_PRESETS, useAddLeaveTypes, withDays, type LeavePreset } from './api'

/** The ready leave types: pick, change the days, add in one go. */
export function LeaveSetDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const q = useLeaveTypesAdmin()
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('webSetupLeaveTitle')} wide>
      <QueryState query={q}>
        {(types) => <LeaveSetForm taken={new Set(types.map((x) => x.code))} onClose={onClose} />}
      </QueryState>
    </Modal>
  )
}

function LeaveSetForm({ taken, onClose }: { taken: Set<string>; onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const add = useAddLeaveTypes()
  const id = useId()
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [days, setDays] = useState<Record<string, string>>(() =>
    Object.fromEntries(LEAVE_PRESETS.map((p) => [p.code, String(p.accrual.per_year)])),
  )
  const chosen = LEAVE_PRESETS.filter((p) => !taken.has(p.code) && !off.has(p.code))
  const bad = chosen.filter((p) => p.tracks_balance && !daysOk(days[p.code]!))

  const rules = (p: LeavePreset) =>
    [
      !p.paid && t('webUnpaid'),
      p.accrual.daily && t('settingsLeaveDaily'),
      ...p.accrual.by_service_years.map((x) =>
        t('webSetupTier', { days: formatNumber(x.days, lang), years: formatNumber(x.years, lang) }),
      ),
      p.carry_over_max !== null && t('webSetupCarry', { n: formatNumber(p.carry_over_max, lang) }),
      p.requires_attachment && t('settingsLeaveAttachment'),
      p.allowed_gender === 'female' && t('settingsLeaveFemaleOnly'),
      t(p.requires_hr_approval ? 'webPathManagerHr' : 'webPathManagerOnly'),
    ]
      .filter(Boolean)
      .join(' · ')

  const submit = async () => {
    if (chosen.length === 0 || bad.length > 0) return
    try {
      const r = await add.mutateAsync(chosen.map((p) => (p.tracks_balance ? withDays(p, Number(days[p.code])) : p)))
      toast.success(t('webSetupLeaveAdded', { n: formatNumber(r.added, lang) }))
      onClose()
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Alert kind="warning">{t('webSetupLeaveNote')}</Alert>
      <ul className="divide-bd flex flex-col divide-y">
        {LEAVE_PRESETS.map((p) => {
          const name = pick(lang, p.name_ar, p.name_en)
          const has = taken.has(p.code)
          const on = !has && !off.has(p.code)
          return (
            <li key={p.code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
              <span className="flex min-w-0 flex-[1_1_240px] items-start gap-2.5">
                <input
                  type="checkbox"
                  id={`${id}-${p.code}`}
                  aria-describedby={`${id}-${p.code}-r`}
                  className="accent-brand mt-1 size-4 shrink-0"
                  checked={has || on}
                  disabled={has}
                  onChange={(e) => {
                    const next = new Set(off)
                    if (e.target.checked) next.delete(p.code)
                    else next.add(p.code)
                    setOff(next)
                  }}
                />
                <span className="flex min-w-0 flex-col">
                  <label htmlFor={`${id}-${p.code}`} className="text-sm font-semibold">
                    {name}
                  </label>
                  <span id={`${id}-${p.code}-r`} className="text-tx2 text-xs">
                    {has ? t('webSetupLeaveHas') : rules(p)}
                  </span>
                </span>
              </span>
              {p.tracks_balance && !has && (
                <span className="flex items-center gap-2">
                  <Input
                    dir="ltr"
                    inputMode="decimal"
                    className="h-9 w-20 text-center"
                    aria-label={t('webSetupDaysOf', { name })}
                    aria-invalid={on && !daysOk(days[p.code]!)}
                    disabled={!on}
                    value={days[p.code]}
                    onChange={(e) => setDays({ ...days, [p.code]: e.target.value })}
                  />
                  <span className="text-tx2 text-xs">{t('webSetupDaysYear')}</span>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {bad.length > 0 && <Alert>{t('webDaysInvalid')}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('commonCancel')}
        </Button>
        <Button type="submit" disabled={chosen.length === 0 || bad.length > 0 || add.isPending}>
          {t('webSetupLeaveAdd', { n: formatNumber(chosen.length, lang) })}
        </Button>
      </div>
    </form>
  )
}
