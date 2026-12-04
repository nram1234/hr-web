import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/Field'
import { Alert } from '@/components/Alert'
import { ROUTES } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { sendPasswordReset } from '../api'
import { AuthLayout } from '../AuthLayout'

export default function ForgotPasswordPage() {
  const { t } = useTranslation()
  const [sent, setSent] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const schema = z.object({ email: z.string().trim().email(t('webAuthEmailInvalid')) })
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '' } })

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setErrorKey(null)
    try {
      await sendPasswordReset(email)
      setSent(true)
    } catch (e) {
      setErrorKey(toAppError(e).key)
    }
  })

  return (
    <AuthLayout title={t('authForgotPassword')} intro={t('webAuthResetIntro')}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {sent && <Alert kind="success">{t('authResetSent')}</Alert>}
        {errorKey && <Alert>{t(errorKey)}</Alert>}
        <Field label={t('authEmail')} error={form.formState.errors.email?.message}>
          <Input dir="ltr" type="email" autoComplete="email" className="text-start" {...form.register('email')} />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
          {t('webAuthSendResetLink')}
        </Button>
        <Link to={ROUTES.login} className="text-brand self-center text-[13px] font-medium hover:underline">
          {t('webAuthBackToLogin')}
        </Link>
      </form>
    </AuthLayout>
  )
}
