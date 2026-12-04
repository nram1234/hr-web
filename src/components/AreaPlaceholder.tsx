import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { PreferencesControls } from '@/components/PreferencesControls'
import { useAuth } from '@/features/auth/AuthProvider'

/** Temporary area page until the shells land (W-05). */
export function AreaPlaceholder({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useTranslation()
  const { session, signOut } = useAuth()
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <PreferencesControls />
      </div>
      <p className="text-tx2" dir="ltr">
        {session?.email}
      </p>
      {children}
      <Button variant="outline" className="self-start" onClick={() => void signOut()}>
        {t('commonSignOut')}
      </Button>
    </main>
  )
}
