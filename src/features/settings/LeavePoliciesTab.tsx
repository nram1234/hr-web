import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ColumnDef } from '@tanstack/react-table'
import { X } from 'lucide-react'
import { Alert } from '@/components/Alert'
import { Card } from '@/components/PageHeader'
import { Modal } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { StatusChip } from '@/components/StatusChip'
import { SwitchRow } from '@/components/Switch'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/Select'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import {
  leaveTypeErrors,
  newLeaveType,
  useLeaveTypesAdmin,
  useSaveLeaveType,
  type Accrual,
  type LeaveTypeDraft,
} from './policies'

export function LeavePoliciesTab({ readOnly }: { readOnly: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useLeaveTypesAdmin()
  const [editing, setEditing] = useState<LeaveTypeDraft | null>(null)
  const n = (v: number | null) => (v == null ? '—' : formatNumber(v, lang, { maximumFractionDigits: 2 }))
  const columns: ColumnDef<LeaveTypeDraft, unknown>[] = [
    {
      id: 'name',
      header: t('settingsLeaveTypeName'),
      cell: ({ row }) => (
        <span className="flex flex-col">
          <b className="font-semibold whitespace-nowrap">{pick(lang, row.original.name_ar, row.original.name_en)}</b>
          <span className="text-tx3 text-xs" dir="ltr">
            {row.original.code}
          </span>
        </span>
      ),
    },
    {
      id: 'per_year',
      header: t('settingsLeavePerYear'),
      cell: ({ row }) => (
        <span className="num">{row.original.tracks_balance ? n(row.original.accrual.per_year) : '—'}</span>
      ),
    },
    {
      id: 'carry',
      header: t('settingsLeaveCarryMax'),
      cell: ({ row }) => <span className="num">{n(row.original.carry_over_max)}</span>,
    },
    {
      id: 'path',
      header: t('webApprovalPath'),
      cell: ({ row }) => (
        <span className="text-tx2 text-xs whitespace-nowrap">
          {t(row.original.requires_hr_approval ? 'webPathManagerHr' : 'webPathManagerOnly')}
        </span>
      ),
    },
    {
      id: 'flags',
      header: t('webLeaveRules'),
      cell: ({ row }) => {
        const x = row.original
        return (
          <span className="flex flex-wrap gap-1">
            {!x.paid && <StatusChip tone="holiday" label={t('webUnpaid')} size="sm" />}
            {x.requires_attachment && <StatusChip tone="leave" label={t('settingsLeaveAttachment')} size="sm" />}
            {x.allowed_gender !== 'all' && (
              <StatusChip
                tone="brand"
                label={t(x.allowed_gender === 'female' ? 'settingsLeaveFemaleOnly' : 'settingsLeaveMaleOnly')}
                size="sm"
              />
            )}
            {x.accrual.daily && <StatusChip tone="brand" label={t('settingsLeaveDaily')} size="sm" />}
            {x.accrual.by_service_years.length > 0 && (
              <StatusChip tone="brand" label={t('settingsLeaveServiceTiers')} size="sm" />
            )}
            {!x.active && <StatusChip status="inactive" size="sm" />}
          </span>
        )
      },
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
          } satisfies ColumnDef<LeaveTypeDraft, unknown>,
        ]),
  ]
  const list = q.data ?? []
  return (
    <Card
      title={t('settingsTabLeavePolicies')}
      actions={
        readOnly ? undefined : (
          <Button size="sm" onClick={() => setEditing(newLeaveType(Math.max(0, ...list.map((x) => x.sort_order)) + 1))}>
            {t('settingsAddLeaveType')}
          </Button>
        )
      }
    >
      <Alert kind="warning">{t('settingsLeaveLawNote')}</Alert>
      <DataTable
        caption={t('settingsTabLeavePolicies')}
        columns={columns}
        data={list}
        rowId={(r) => r.id ?? 'new'}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
      />
      {editing && <LeaveTypeDialog type={editing} codes={list.map((x) => x.code)} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function LeaveTypeDialog({ type, codes, onClose }: { type: LeaveTypeDraft; codes: string[]; onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const save = useSaveLeaveType()
  const [x, setX] = useState(type)
  const [tried, setTried] = useState(false)
  const set = (p: Partial<LeaveTypeDraft>) => setX((v) => ({ ...v, ...p }))
  const setAcc = (p: Partial<Accrual>) => setX((v) => ({ ...v, accrual: { ...v.accrual, ...p } }))
  const errors = leaveTypeErrors(x, codes)
  const show = (k: keyof typeof errors) => (tried && errors[k] ? t(errors[k]!) : undefined)
  const num = (v: string) => (v.trim() === '' ? null : Number(v))
  const submit = async () => {
    setTried(true)
    if (Object.keys(errors).length) return
    try {
      await save.mutateAsync(x)
      toast.success(t('settingsSaved'))
      onClose()
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  const tiers = x.accrual.by_service_years
  return (
    <Modal
      open
      wide
      onOpenChange={(o) => !o && onClose()}
      title={type.id ? pick(lang, type.name_ar, type.name_en) : t('settingsAddLeaveType')}
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('settingsLeaveTypeName')} error={show('name_ar')}>
            <Input value={x.name_ar} onChange={(e) => set({ name_ar: e.target.value })} />
          </Field>
          <Field label={`${t('settingsLeaveTypeName')} (EN)`}>
            <Input dir="ltr" value={x.name_en ?? ''} onChange={(e) => set({ name_en: e.target.value })} />
          </Field>
          <Field label={t('settingsLeaveCode')} error={show('code')} hint={type.id ? undefined : 'annual'}>
            <Input
              dir="ltr"
              value={x.code}
              disabled={!!type.id}
              onChange={(e) => set({ code: e.target.value.trim().toLowerCase() })}
            />
          </Field>
        </div>
        <SwitchRow
          label={t('settingsLeaveTracksBalance')}
          checked={x.tracks_balance}
          onChange={(v) => set({ tracks_balance: v })}
        />
        {x.tracks_balance && (
          <div className="rounded-control bg-sunken flex flex-col gap-3 p-3">
            <div className="grid items-end gap-3 sm:grid-cols-2">
              <Field label={t('settingsLeavePerYear')} error={show('per_year')}>
                <Input
                  type="number"
                  step="0.5"
                  value={x.accrual.per_year}
                  onChange={(e) => setAcc({ per_year: Number(e.target.value) })}
                />
              </Field>
              <SwitchRow
                label={t('settingsLeaveDaily')}
                checked={x.accrual.daily}
                onChange={(v) => setAcc({ daily: v })}
              />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-tx2 mb-1 text-[13px] font-medium">{t('settingsLeaveServiceTiers')}</legend>
              {tiers.map((tier, i) => (
                <div key={i} className="flex items-end gap-2">
                  <Field label={t('settingsLeaveTierYears')}>
                    <Input
                      type="number"
                      value={tier.years}
                      onChange={(e) =>
                        setAcc({
                          by_service_years: tiers.map((y, j) =>
                            j === i ? { ...y, years: Number(e.target.value) } : y,
                          ),
                        })
                      }
                    />
                  </Field>
                  <Field label={t('settingsLeavePerYear')}>
                    <Input
                      type="number"
                      step="0.5"
                      value={tier.days}
                      onChange={(e) =>
                        setAcc({
                          by_service_years: tiers.map((y, j) => (j === i ? { ...y, days: Number(e.target.value) } : y)),
                        })
                      }
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${t('commonDelete')} — ${t('settingsLeaveTierRow', { years: tier.years, days: tier.days })}`}
                    onClick={() => setAcc({ by_service_years: tiers.filter((_, j) => j !== i) })}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              ))}
              {show('tiers') && (
                <p role="alert" className="text-absent-tx text-[13px]">
                  {show('tiers')}
                </p>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => setAcc({ by_service_years: [...tiers, { years: 10, days: 30 }] })}
              >
                {t('webAddTier')}
              </Button>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('settingsLeaveCarryMax')} error={show('numbers')}>
                <Input
                  type="number"
                  value={x.carry_over_max ?? ''}
                  onChange={(e) => set({ carry_over_max: num(e.target.value) })}
                />
              </Field>
              <Field label={t('settingsLeaveExpiry')}>
                <Input
                  type="number"
                  value={x.expires_after_months ?? ''}
                  onChange={(e) => set({ expires_after_months: num(e.target.value) })}
                />
              </Field>
            </div>
          </div>
        )}
        <Field label={t('settingsLeaveAllowedGender')}>
          <Select
            value={x.allowed_gender}
            onChange={(e) => set({ allowed_gender: e.target.value as LeaveTypeDraft['allowed_gender'] })}
          >
            <option value="all">{t('genderAll')}</option>
            <option value="female">{t('genderFemale')}</option>
            <option value="male">{t('genderMale')}</option>
          </Select>
        </Field>
        <Field label={t('settingsLeaveMaxPerRequest')}>
          <Input
            type="number"
            value={x.max_days_per_request ?? ''}
            onChange={(e) => set({ max_days_per_request: num(e.target.value) })}
          />
        </Field>
        <div className="grid gap-x-6 sm:grid-cols-2">
          <SwitchRow label={t('settingsLeavePaid')} checked={x.paid} onChange={(v) => set({ paid: v })} />
          <SwitchRow
            label={t('settingsLeaveHrApproval')}
            checked={x.requires_hr_approval}
            onChange={(v) => set({ requires_hr_approval: v })}
          />
          <SwitchRow
            label={t('settingsLeaveAttachment')}
            checked={x.requires_attachment}
            onChange={(v) => set({ requires_attachment: v })}
          />
          <SwitchRow
            label={t('settingsLeaveWeekends')}
            checked={x.counts_weekends}
            onChange={(v) => set({ counts_weekends: v })}
          />
          <SwitchRow
            label={t('settingsLeaveHalfDay')}
            checked={x.allows_half_day}
            onChange={(v) => set({ allows_half_day: v })}
          />
          <SwitchRow label={t('webLeaveTypeActive')} checked={x.active} onChange={(v) => set({ active: v })} />
        </div>
        <p className="text-tx2 text-xs">
          {t('webApprovalPath')}: {t(x.requires_hr_approval ? 'webPathManagerHr' : 'webPathManagerOnly')}
        </p>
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
