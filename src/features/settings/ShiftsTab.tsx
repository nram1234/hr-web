import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ColumnDef } from '@tanstack/react-table'
import { Card } from '@/components/PageHeader'
import { Modal } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { StatusChip } from '@/components/StatusChip'
import { SwitchRow } from '@/components/Switch'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pick, useMe } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { useWeekdays } from './useWeekdays'
import { hhmm, isNight, newShift, shiftErrors, useSaveShift, useShiftsAdmin, type ShiftDraft } from './policies'

export function ShiftsTab({ readOnly }: { readOnly: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useShiftsAdmin()
  const days = useWeekdays()
  const weekend = useMe().data?.tenant?.weekendDays ?? [5, 6]
  const [editing, setEditing] = useState<ShiftDraft | null>(null)
  const hours = (min: number) => t('commonHoursShort', { n: Math.round((min / 60) * 10) / 10 })

  const columns: ColumnDef<ShiftDraft, unknown>[] = [
    {
      id: 'name',
      header: t('settingsShiftName'),
      cell: ({ row }) => (
        <b className="font-semibold whitespace-nowrap">{pick(lang, row.original.name_ar, row.original.name_en)}</b>
      ),
    },
    {
      id: 'time',
      header: t('webShiftTime'),
      cell: ({ row }) => {
        const s = row.original
        if (s.flexible)
          return (
            <span className="whitespace-nowrap">
              {t('settingsShiftFlexible')} · {hours(s.required_minutes ?? 0)}
            </span>
          )
        return (
          <span className="flex flex-wrap items-center gap-2">
            <span className="num">
              {hhmm(s.start_time)}–{hhmm(s.end_time)}
            </span>
            {isNight(s) && <StatusChip tone="remote" label={t('settingsShiftNight')} size="sm" />}
          </span>
        )
      },
    },
    {
      id: 'grace',
      header: t('settingsShiftGrace'),
      cell: ({ row }) => <span className="num">{row.original.grace_minutes ?? '—'}</span>,
    },
    {
      id: 'break',
      header: t('settingsShiftBreak'),
      cell: ({ row }) => <span className="num">{row.original.break_minutes}</span>,
    },
    {
      id: 'days',
      header: t('settingsShiftDays'),
      cell: ({ row }) => (
        <span className="text-tx2 text-xs">
          {days
            .filter((d) => row.original.work_days.includes(d.d))
            .map((d) => d.name)
            .join(' · ')}
        </span>
      ),
    },
    {
      id: 'active',
      header: t('webStatus'),
      cell: ({ row }) => <StatusChip status={row.original.active ? 'active' : 'inactive'} size="sm" />,
    },
    ...(readOnly
      ? []
      : [
          {
            id: 'edit',
            header: () => <span className="sr-only">{t('commonEdit')}</span>,
            cell: ({ row }) => (
              <Button
                size="sm"
                variant="outline"
                aria-label={`${t('commonEdit')} — ${pick(lang, row.original.name_ar, row.original.name_en)}`}
                onClick={() => setEditing(row.original)}
              >
                {t('commonEdit')}
              </Button>
            ),
          } satisfies ColumnDef<ShiftDraft, unknown>,
        ]),
  ]
  return (
    <Card
      title={t('settingsTabShifts')}
      actions={
        readOnly ? undefined : (
          <Button size="sm" onClick={() => setEditing(newShift(weekend))}>
            {t('settingsAddShift')}
          </Button>
        )
      }
    >
      <DataTable
        caption={t('settingsTabShifts')}
        columns={columns}
        data={q.data ?? []}
        rowId={(r) => r.id ?? 'new'}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
      />
      {editing && <ShiftDialog shift={editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function ShiftDialog({ shift, onClose }: { shift: ShiftDraft; onClose: () => void }) {
  const { t } = useTranslation()
  const days = useWeekdays()
  const save = useSaveShift()
  const [s, setS] = useState(shift)
  const [tried, setTried] = useState(false)
  const set = (p: Partial<ShiftDraft>) => setS((x) => ({ ...x, ...p }))
  const errors = shiftErrors(s)
  const show = (k: keyof typeof errors) => (tried && errors[k] ? t(errors[k]!) : undefined)
  const int = (v: string) => (v.trim() === '' ? null : Number(v))
  const submit = async () => {
    setTried(true)
    if (Object.keys(errors).length) return
    try {
      await save.mutateAsync(s)
      toast.success(t('settingsSaved'))
      onClose()
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={shift.id ? t('commonEdit') : t('settingsAddShift')}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('settingsShiftName')} error={show('name_ar')}>
            <Input value={s.name_ar} onChange={(e) => set({ name_ar: e.target.value })} />
          </Field>
          <Field label={`${t('settingsShiftName')} (EN)`}>
            <Input dir="ltr" value={s.name_en ?? ''} onChange={(e) => set({ name_en: e.target.value })} />
          </Field>
        </div>
        <SwitchRow label={t('settingsShiftFlexible')} checked={s.flexible} onChange={(v) => set({ flexible: v })} />
        {s.flexible ? (
          <Field label={t('settingsShiftRequired')} error={show('required')}>
            <Input
              type="number"
              step="0.5"
              value={s.required_minutes == null ? '' : s.required_minutes / 60}
              onChange={(e) =>
                set({ required_minutes: e.target.value === '' ? null : Math.round(Number(e.target.value) * 60) })
              }
            />
          </Field>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('settingsShiftStart')} error={show('times')}>
                <Input
                  type="time"
                  dir="ltr"
                  value={hhmm(s.start_time)}
                  onChange={(e) => set({ start_time: e.target.value || null })}
                />
              </Field>
              <Field label={t('settingsShiftEnd')}>
                <Input
                  type="time"
                  dir="ltr"
                  value={hhmm(s.end_time)}
                  onChange={(e) => set({ end_time: e.target.value || null })}
                />
              </Field>
            </div>
            {isNight(s) && <StatusChip tone="remote" label={t('settingsShiftNight')} className="self-start" />}
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('settingsShiftGrace')} error={show('numbers')}>
            <Input
              type="number"
              value={s.grace_minutes ?? ''}
              onChange={(e) => set({ grace_minutes: int(e.target.value) })}
            />
          </Field>
          <Field label={t('settingsShiftBreak')}>
            <Input
              type="number"
              value={s.break_minutes}
              onChange={(e) => set({ break_minutes: int(e.target.value) ?? 0 })}
            />
          </Field>
        </div>
        <fieldset>
          <legend className="text-tx2 mb-1.5 text-[13px] font-medium">{t('settingsShiftDays')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {days.map(({ d, name }) => {
              const on = s.work_days.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ work_days: on ? s.work_days.filter((x) => x !== d) : [...s.work_days, d] })}
                  className={cn(
                    'rounded-pill h-9 border px-3 text-sm',
                    on ? 'border-brand bg-brand text-on-brand' : 'border-bd2 text-tx2 hover:bg-sunken',
                  )}
                >
                  {name}
                </button>
              )
            })}
          </div>
          {show('days') && (
            <p role="alert" className="text-absent-tx mt-1 text-[13px]">
              {show('days')}
            </p>
          )}
        </fieldset>
        <SwitchRow label={t('webShiftActive')} checked={s.active} onChange={(v) => set({ active: v })} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {t('commonSave')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
