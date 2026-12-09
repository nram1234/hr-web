import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/Field'
import { PasswordInput } from '@/components/PasswordInput'
import { Alert } from '@/components/Alert'
import { toast } from '@/components/Toast'
import { toAppError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { changePassword, PASSWORD_MIN, passwordStrength, type Strength } from './api'

const STRENGTH: Record<Exclude<Strength, 0>, { key: string; bar: string; dot: string }> = {
  1: { key: 'webAccountStrengthWeak', bar: 'bg-absent', dot: 'bg-absent' },
  2: { key: 'webAccountStrengthFair', bar: 'bg-late', dot: 'bg-late' },
  3: { key: 'webAccountStrengthGood', bar: 'bg-ok', dot: 'bg-ok' },
  4: { key: 'webAccountStrengthStrong', bar: 'bg-ok', dot: 'bg-ok' },
}

/** Bar + dot + word (never colour alone). */
export function StrengthMeter({ password }: { password: string }) {
  const { t } = useTranslation()
  const s = passwordStrength(password)
  if (s === 0) return null
  const cfg = STRENGTH[s]
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-1.5 flex-1 rounded-full', i <= s ? cfg.bar : 'bg-sunken')} />
        ))}
      </div>
      <span className="text-tx2 inline-flex items-center gap-1.5 text-xs font-medium">
        <span className={cn('size-2 rounded-full', cfg.dot)} aria-hidden />
        {t('webAccountStrength')}: {t(cfg.key)}
      </span>
    </div>
  )
}

/**
 * Self-service password change. The server verifies the current password and refuses re-use;
 * these checks only give early feedback.
 */
export function ChangePasswordForm() {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const schema = z
    .object({
      current: z.string().min(1, t('webAccountCurrentRequired')),
      next: z.string().min(PASSWORD_MIN, t('authPasswordTooShort')),
      confirm: z.string().min(1, t('webAccountConfirmRequired')),
    })
    .refine((v) => v.next === v.confirm, { path: ['confirm'], message: t('webAuthPasswordsDontMatch') })
    .refine((v) => !v.current || v.next !== v.current, { path: ['next'], message: t('errSamePassword') })
  type Values = z.infer<typeof schema>
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { current: '', next: '', confirm: '' } })
  const { errors, isSubmitting } = form.formState
  const next = useWatch({ control: form.control, name: 'next' })

  const onSubmit = form.handleSubmit(async ({ current, next }) => {
    setErrorKey(null)
    setDone(false)
    try {
      await changePassword(current, next)
      form.reset()
      setDone(true)
      toast.success(t('webAccountPasswordChanged'))
    } catch (e) {
      const err = toAppError(e)
      if (err.key === 'webAccountErrWrongCurrent') {
        form.setError('current', { message: t(err.key) }, { shouldFocus: true })
        return
      }
      if (err.key === 'errSessionExpired') {
        await signOut('expired')
        return
      }
      setErrorKey(err.key)
    }
  })

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex max-w-md flex-col gap-4"
      aria-label={t('webAccountChangePassword')}
    >
      {errorKey && <Alert>{t(errorKey)}</Alert>}
      {done && (
        <Alert kind="success" className="flex items-start gap-2">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{t('webAccountPasswordChangedBody')}</span>
        </Alert>
      )}
      <Field label={t('webAccountCurrentPassword')} error={errors.current?.message}>
        <PasswordInput autoComplete="current-password" {...form.register('current')} />
      </Field>
      <Field label={t('webAccountNewPassword')} error={errors.next?.message} hint={t('webAccountPasswordHint')}>
        <PasswordInput autoComplete="new-password" {...form.register('next')} />
      </Field>
      <StrengthMeter password={next} />
      <Field label={t('webAuthConfirmPassword')} error={errors.confirm?.message}>
        <PasswordInput autoComplete="new-password" {...form.register('confirm')} />
      </Field>
      <div>
        <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting || undefined}>
          {isSubmitting ? t('webAccountSaving') : t('webAccountChangePassword')}
        </Button>
      </div>
    </form>
  )
}
