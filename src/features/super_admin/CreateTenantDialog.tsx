import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ConfirmDialog'
import { Field } from '@/components/Field'
import { Select } from '@/components/Select'
import { Alert } from '@/components/Alert'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { CODE_RE, COUNTRIES, countryLabel, useCreateTenant, usePlans } from './api'

/** New company (sa_create_tenant) + its admin; then the admin invite (invite-employees, tenant_admin). */
export function CreateTenantDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const plans = usePlans()
  const create = useCreateTenant()
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const required = t('commonRequired')
  const schema = z.object({
    name: z.string().trim().min(2, required),
    name_en: z.string().trim(),
    code: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => CODE_RE.test(v), t('webSaCodeRule')),
    country: z.string().min(2),
    plan: z.string().min(1, required),
    seats: z.string().refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) > 0), t('errInvalidRequest')),
    trial_days: z.string().refine((v) => /^\d+$/.test(v) && Number(v) <= 90, t('webSaTrialRule')),
    admin_name: z.string().trim().min(2, required),
    admin_email: z.string().trim().email(t('webSaEmailRule')),
  })
  type Values = z.input<typeof schema>
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      name_en: '',
      code: '',
      country: 'EG',
      plan: 'starter',
      seats: '',
      trial_days: '14',
      admin_name: '',
      admin_email: '',
    },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (v) => {
    setErrorKey(null)
    try {
      const r = await create.mutateAsync({
        name: v.name,
        name_en: v.name_en,
        code: v.code,
        country: v.country,
        plan: v.plan,
        seats: v.seats ? Number(v.seats) : null,
        trial_days: Number(v.trial_days),
        admin_name: v.admin_name,
        admin_email: v.admin_email,
      })
      toast.success(t('saCreated', { code: r.code }))
      if (r.invite !== 'sent') toast.info(t(r.invite === 'unavailable' ? 'webSaInviteLater' : 'webSaInviteFailed'))
      onCreated(r.tenantId)
      onClose()
    } catch (e) {
      setErrorKey(toAppError(e).key)
    }
  })

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('saCreateTitle')} wide>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {errorKey && <Alert>{t(errorKey === 'errDuplicate' ? 'webSaCodeTaken' : errorKey)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('saCreateName')} error={errors.name?.message}>
            <Input {...form.register('name')} />
          </Field>
          <Field label={t('webSaNameEn')} error={errors.name_en?.message}>
            <Input dir="ltr" {...form.register('name_en')} />
          </Field>
          <Field label={t('saCreateCode')} error={errors.code?.message} hint={t('webSaCodeHint')}>
            <Input dir="ltr" autoCapitalize="characters" className="uppercase" {...form.register('code')} />
          </Field>
          <Field label={t('saCreateCountry')}>
            <Select {...form.register('country')}>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {countryLabel(t, c)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('saColPlan')} error={errors.plan?.message}>
            <Select {...form.register('plan')} disabled={plans.isPending}>
              {(plans.data ?? []).map((p) => (
                <option key={p.code} value={p.code}>
                  {pick(lang, p.name_ar, p.name_en)}
                  {p.max_employees ? ` · ${t('webSaUpTo', { n: formatNumber(p.max_employees, lang) })}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('saDetailSeats')} error={errors.seats?.message} hint={t('webSaSeatsHint')}>
            <Input inputMode="numeric" dir="ltr" {...form.register('seats')} />
          </Field>
          <Field label={t('saCreateTrialDays')} error={errors.trial_days?.message}>
            <Input inputMode="numeric" dir="ltr" {...form.register('trial_days')} />
          </Field>
        </div>
        <fieldset className="border-bd flex flex-col gap-4 border-t pt-4">
          <legend className="text-tx2 pe-2 text-sm font-semibold">{t('webSaAdminSection')}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('saCreateAdminName')} error={errors.admin_name?.message}>
              <Input {...form.register('admin_name')} />
            </Field>
            <Field label={t('saCreateAdminEmail')} error={errors.admin_email?.message}>
              <Input type="email" dir="ltr" {...form.register('admin_email')} />
            </Field>
          </div>
          <p className="text-tx3 text-xs">{t('webSaAdminHint')}</p>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {t('saAddTenant')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
