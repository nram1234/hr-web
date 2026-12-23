import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Modal } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/Field'
import { Select } from '@/components/Select'
import { Alert } from '@/components/Alert'
import { LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { useOrgFilters } from '@/features/org/useOrg'
import { pick, useMe, useTenantTimezone } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { localDateKey } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { WORK_TYPES } from './api'
import {
  DOW_KEYS,
  EMPLOYEE_STATUSES,
  GENDERS,
  emptyForm,
  employeeSchema,
  possibleManagers,
  useEmployeeForEdit,
  useFormOptions,
  useSaveEmployee,
  type EmployeeFormIn,
  type EmployeeFormOut,
} from './form'

const TYPE_KEY: Record<string, string> = {
  office: 'workTypeOffice',
  remote: 'workTypeRemote',
  field: 'workTypeField',
  hybrid: 'workTypeHybrid',
}
const STATUS_KEY: Record<string, string> = {
  invited: 'employeesStatusInvited',
  active: 'employeesStatusActive',
  suspended: 'employeesStatusSuspended',
  terminated: 'employeesStatusTerminated',
}

/** Add (id = null) or edit an employee. Edit loads the row first. */
export function EmployeeFormDialog({
  id,
  onClose,
  onSaved,
}: {
  id: string | null
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const { t } = useTranslation()
  const existing = useEmployeeForEdit(id)
  // The selects need their options before the form mounts: a native <select> whose saved value has no
  // <option> yet shows "—", and keeps showing it when the options arrive (seen after a page refresh).
  const org = useOrgFilters()
  const opts = useFormOptions()
  const loading = (id && existing.isPending) || org.isPending || opts.isPending
  const error = (id && existing.error) || org.error || opts.error
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(id ? 'employeesFormTitleEdit' : 'employeesFormTitleNew')}
      wide
    >
      {error ? (
        <Alert>{t(toAppError(error).key)}</Alert>
      ) : loading ? (
        <LoadingBlock />
      ) : (
        <EmployeeForm id={id} initial={existing.data ?? emptyForm()} onClose={onClose} onSaved={onSaved} />
      )}
    </Modal>
  )
}

function EmployeeForm({
  id,
  initial,
  onClose,
  onSaved,
}: {
  id: string | null
  initial: EmployeeFormIn
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const org = useOrgFilters()
  const opts = useFormOptions()
  const weekendDays = useMe().data?.tenant?.weekendDays
  const weekend = useMemo(() => weekendDays ?? [5, 6], [weekendDays])
  const save = useSaveEmployee()
  const form = useForm<EmployeeFormIn, unknown, EmployeeFormOut>({
    resolver: zodResolver(employeeSchema(t)),
    defaultValues: initial,
  })
  const { register, control, formState, handleSubmit, setValue } = form
  const workType = useWatch({ control, name: 'work_type' })
  const status = useWatch({ control, name: 'status' })
  const today = localDateKey(new Date(), useTenantTimezone())
  const err = (k: keyof EmployeeFormIn) => formState.errors[k]?.message as string | undefined

  // A new hybrid employee starts with every working day in the office.
  useEffect(() => {
    if (workType !== 'hybrid') return
    const cur = form.getValues('hybrid_schedule')
    if (Object.keys(cur).length === 0)
      setValue(
        'hybrid_schedule',
        Object.fromEntries(DOW_KEYS.filter((_, i) => !weekend.includes(i)).map((k) => [k, 'office' as const])),
      )
  }, [workType, weekend, form, setValue])

  const onSubmit = handleSubmit(async (v) => {
    const newId = await save.mutateAsync({ id, v })
    toast.success(t('employeesSaved'))
    onSaved?.(newId)
    onClose()
  })
  const dayName = (i: number) =>
    new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 11, 6 + i, 12)),
    ) // 6 Dec 2026 = Sunday

  return (
    <form onSubmit={(e) => void onSubmit(e).catch(() => undefined)} noValidate className="flex flex-col gap-4">
      {save.error ? <Alert>{t(toAppError(save.error).key)}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('employeesFieldNameAr')} error={err('full_name_ar')}>
          <Input {...register('full_name_ar')} autoComplete="off" />
        </Field>
        <Field label={`${t('employeesFieldNameEn')} (${t('commonOptional')})`} error={err('full_name_en')}>
          <Input {...register('full_name_en')} dir="ltr" autoComplete="off" />
        </Field>
        <Field label={t('employeesFieldEmail')} error={err('email')}>
          <Input {...register('email')} type="email" dir="ltr" autoComplete="off" />
        </Field>
        <Field label={t('employeesFieldPhone')} error={err('phone')} hint={t('employeesEmailOrPhone')}>
          <Input {...register('phone')} type="tel" dir="ltr" autoComplete="off" />
        </Field>
        <Field label={`${t('employeesFieldEmployeeNo')} (${t('commonOptional')})`} error={err('employee_no')}>
          <Input {...register('employee_no')} dir="ltr" />
        </Field>
        <Field label={`${t('employeesFieldJobTitle')} (${t('commonOptional')})`} error={err('job_title')}>
          <Input {...register('job_title')} />
        </Field>
        <Field label={t('employeesColDepartment')}>
          <Select {...register('department_id')}>
            <option value="">—</option>
            {org.data?.departments
              .filter((d) => d.active !== false || d.id === initial.department_id)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {pick(lang, d.name_ar, d.name_en)}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('employeesColBranch')}>
          <Select {...register('branch_id')}>
            <option value="">—</option>
            {org.data?.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {pick(lang, b.name_ar, b.name_en)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('employeesColManager')}>
          <Select {...register('manager_id')}>
            <option value="">—</option>
            {possibleManagers(opts.data?.managers ?? [], id).map((m) => (
              <option key={m.id} value={m.id}>
                {pick(lang, m.name_ar, m.name_en)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('employeesColShift')}>
          <Select {...register('shift_id')}>
            <option value="">—</option>
            {opts.data?.shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {pick(lang, s.name_ar, s.name_en)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('employeesFieldWorkType')}>
          <Select {...register('work_type')}>
            {WORK_TYPES.map((w) => (
              <option key={w} value={w}>
                {t(TYPE_KEY[w]!)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('employeesFieldGender')} error={err('gender')}>
          <Select {...register('gender')}>
            <option value="">—</option>
            {GENDERS.map((g) => (
              <option key={g} value={g}>
                {t(g === 'female' ? 'genderFemale' : 'genderMale')}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={`${t('employeesFieldHiredAt')} (${t('commonOptional')})`} error={err('hired_at')}>
          <Input {...register('hired_at')} type="date" dir="ltr" />
        </Field>
        {id && (
          <Field label={t('employeesFieldStatus')}>
            <Select
              {...register('status', {
                onChange: (e: { target: { value: string } }) => {
                  if (e.target.value === 'terminated' && !form.getValues('ended_on')) setValue('ended_on', today)
                },
              })}
            >
              {EMPLOYEE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(STATUS_KEY[s]!)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {id && status === 'terminated' && (
          <Field label={t('employeesFieldEndedOn')} error={err('ended_on')} hint={t('employeesEndedOnHint')}>
            <Input {...register('ended_on')} type="date" dir="ltr" />
          </Field>
        )}
      </div>

      {workType === 'hybrid' && (
        <Controller
          control={control}
          name="hybrid_schedule"
          render={({ field }) => (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t('employeesFieldHybridSchedule')}</legend>
              <div className="flex flex-wrap gap-2">
                {DOW_KEYS.map((k, i) => {
                  if (weekend.includes(i)) return null
                  const v = field.value[k] ?? 'office'
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-label={`${dayName(i)}: ${t(v === 'office' ? 'employeesHybridOffice' : 'employeesHybridRemote')}`}
                      onClick={() => field.onChange({ ...field.value, [k]: v === 'office' ? 'remote' : 'office' })}
                      className={cn(
                        'rounded-control flex flex-col items-center gap-0.5 border px-3 py-2 text-xs',
                        v === 'office' ? 'border-brand bg-tint text-brand' : 'border-bd bg-remote-bg text-remote-tx',
                      )}
                    >
                      <b className="font-semibold">{dayName(i)}</b>
                      {t(v === 'office' ? 'employeesHybridOffice' : 'employeesHybridRemote')}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )}
        />
      )}

      {(workType === 'field' || workType === 'hybrid') && (opts.data?.sites.length ?? 0) > 0 && (
        <Controller
          control={control}
          name="site_ids"
          render={({ field }) => (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t('employeesFieldSites')}</legend>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {opts.data!.sites.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-brand size-4"
                      checked={field.value.includes(s.id)}
                      onChange={(e) =>
                        field.onChange(
                          e.target.checked ? [...field.value, s.id] : field.value.filter((x) => x !== s.id),
                        )
                      }
                    />
                    {pick(lang, s.name_ar, s.name_en)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        />
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('commonCancel')}
        </Button>
        <Button type="submit" disabled={formState.isSubmitting}>
          {t('commonSave')}
        </Button>
      </div>
    </form>
  )
}
