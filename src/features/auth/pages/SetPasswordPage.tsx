import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/Field'
import { PasswordInput } from '@/components/PasswordInput'
import { Alert } from '@/components/Alert'
import { homeFor, ROUTES } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { setPassword } from '../api'
import { useAuth } from '../AuthProvider'
import { AuthLayout } from '../AuthLayout'

export default function SetPasswordPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { session, setPasswordSetup } = useAuth()
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const schema = z
    .object({ password: z.string().min(8, t('authPasswordTooShort')), confirm: z.string() })
    .refine((v) => v.password === v.confirm, { path: ['confirm'], message: t('webAuthPasswordsDontMatch') })
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirm: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setErrorKey(null)
    try {
      await setPassword(password)
      setPasswordSetup(false)
      navigate(session ? homeFor(session) : ROUTES.login, { replace: true })
    } catch (e) {
      setErrorKey(toAppError(e).key)
    }
  })

  return (
    <AuthLayout title={t('authSetPasswordTitle')} intro={session?.email ?? undefined}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {!session && <Alert>{t('webAuthLinkExpired')}</Alert>}
        {errorKey && <Alert>{t(errorKey)}</Alert>}
        <Field label={t('authPassword')} error={errors.password?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('password')} />
        </Field>
        <Field label={t('webAuthConfirmPassword')} error={errors.confirm?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('confirm')} />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting || !session}>
          {t('authSetPasswordAction')}
        </Button>
      </form>
    </AuthLayout>
  )
}
