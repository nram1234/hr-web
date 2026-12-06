import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Select'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTenantTimezone } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { localDateKey } from '@/lib/format'
import { useCycleActions } from './api'
import { periodFor } from './logic'

export function OpenCycleDialog({ onClose, onOpened }: { onClose: () => void; onOpened: (id: string) => void }) {
  const { t } = useTranslation()
  const tz = useTenantTimezone()
  const today = localDateKey(new Date(), tz)
  const { open } = useCycleActions()
  const [type, setType] = useState<'monthly' | 'annual'>('monthly')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [year, setYear] = useState(today.slice(0, 4))
  const [name, setName] = useState('')
  const [self, setSelf] = useState('')
  const [manager, setManager] = useState('')
  const [publish, setPublish] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = type === 'annual' ? year : month
    if (type === 'annual' ? !/^\d{4}$/.test(value) : !/^\d{4}-\d{2}$/.test(value))
      return setError(t('errInvalidRequest'))
    if ((self && manager && manager < self) || (manager && publish && publish < manager))
      return setError(t('errEndBeforeStart'))
    const { start, end } = periodFor(type, value)
    const deadlines = Object.fromEntries(
      Object.entries({ self, manager, calibration: publish }).filter(([, v]) => v),
    ) as { self?: string; manager?: string; calibration?: string }
    try {
      const r = await open.mutateAsync({ type, start, end, name: name.trim() || null, deadlines })
      toast.success(t('evOpened', { self: r.self_forms, mgr: r.manager_forms }))
      onOpened(r.cycle_id)
      onClose()
    } catch (err) {
      setError(t(toAppError(err).key))
    }
  }

  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={t('evOpenTitle')}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <Segmented
          label={t('evOpenType')}
          value={type}
          onChange={setType}
          options={[
            { value: 'monthly', label: t('evCycleType_monthly') },
            { value: 'annual', label: t('evCycleType_annual') },
          ]}
        />
        {type === 'monthly' ? (
          <Field label={t('evOpenMonth')}>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </Field>
        ) : (
          <Field label={t('evOpenYear')}>
            <Input type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(e.target.value)} />
          </Field>
        )}
        <Field label={t('evOpenName')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('evOpenDeadlineSelf')}>
            <Input type="date" value={self} onChange={(e) => setSelf(e.target.value)} />
          </Field>
          <Field label={t('evOpenDeadlineManager')}>
            <Input type="date" value={manager} onChange={(e) => setManager(e.target.value)} />
          </Field>
          <Field label={t('evOpenDeadlineCalibration')}>
            <Input type="date" value={publish} onChange={(e) => setPublish(e.target.value)} />
          </Field>
        </div>
        <p className="text-tx2 text-[13px] leading-relaxed">{t('evOpenHint')}</p>
        {error && (
          <p role="alert" className="text-absent-tx text-sm">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={open.isPending}>
            {t('evOpenCycle')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
