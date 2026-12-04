import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/Field'
import { PasswordInput } from '@/components/PasswordInput'
import { Alert } from '@/components/Alert'
import { ROUTES } from '@/lib/auth'
import { signIn } from '../api'
import { useAuth } from '../AuthProvider'
import { AuthLayout } from '../AuthLayout'

const LAST_CODE = 'hr.companyCode'

export default function LoginPage({ superAdmin = false }: { superAdmin?: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { signedOutReason, setSigningIn } = useAuth()
  const [errorKey, setErrorKey] = useState<string | null>(null)
  useEffect(() => () => setSigningIn(false), [setSigningIn])

  const schema = z.object({
    companyCode: superAdmin ? z.string() : z.string().trim().min(1, t('commonRequired')),
    identifier: z.string().trim().min(1, t('commonRequired')),
    password: z.string().min(1, t('commonRequired')),
  })
  type Values = z.infer<typeof schema>
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { companyCode: localStorage.getItem(LAST_CODE) ?? '', identifier: '', password: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (v) => {
    setErrorKey(null)
    setSigningIn(true) // keeps the guard from redirecting until we know the tenant matches
    const res = await signIn({
      companyCode: superAdmin ? null : v.companyCode,
      identifier: v.identifier,
      password: v.password,
      from: params.get('from'),
    })
    if (!res.ok) {
      setSigningIn(false)
      setErrorKey(res.errorKey)
      return
    }
    if (!superAdmin) localStorage.setItem(LAST_CODE, v.companyCode.trim().toUpperCase())
    void navigate(res.to, { replace: true }) // the flag clears when this page unmounts
  })

  return (
    <AuthLayout
      title={superAdmin ? t('authSuperAdminLink') : t('webAuthWelcome')}
      intro={superAdmin ? undefined : t('webAuthIntro')}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {signedOutReason && !errorKey && <Alert kind="info">{t('authSessionExpired')}</Alert>}
        {errorKey && <Alert>{t(errorKey)}</Alert>}
        {!superAdmin && (
          <Field label={t('authCompanyCode')} error={errors.companyCode?.message} hint={t('authCompanyCodeHint')}>
            <Input
              dir="ltr"
              autoComplete="organization"
              autoCapitalize="characters"
              className="text-start uppercase"
              {...form.register('companyCode')}
            />
          </Field>
        )}
        <Field label={t(superAdmin ? 'authEmail' : 'webAuthIdentifier')} error={errors.identifier?.message}>
          <Input
            dir="ltr"
            type={superAdmin ? 'email' : 'text'}
            autoComplete="username"
            inputMode={superAdmin ? 'email' : 'text'}
            className="text-start"
            {...form.register('identifier')}
          />
        </Field>
        <Field label={t('authPassword')} error={errors.password?.message}>
          <PasswordInput autoComplete="current-password" {...form.register('password')} />
        </Field>
        <Link to={ROUTES.forgotPassword} className="text-brand self-start text-[13px] font-medium hover:underline">
          {t('authForgotPassword')}
        </Link>
        <Button type="submit" size="lg" className="mt-2 w-full" disabled={isSubmitting}>
          {isSubmitting ? t('commonLoading') : t('authSignIn')}
        </Button>
        <Link
          to={superAdmin ? ROUTES.login : ROUTES.saLogin}
          className="text-tx2 self-center text-[13px] hover:underline"
        >
          {superAdmin ? t('webAuthBackToLogin') : t('authSuperAdminLink')}
        </Link>
      </form>
    </AuthLayout>
  )
}

export function SuperAdminLoginPage() {
  return <LoginPage superAdmin />
}
