import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { PreferencesControls } from '@/components/PreferencesControls'
import { TimeText } from '@/components/TimeText'
import { formatDateLong } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'

export function App() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const now = new Date()
  return (
    <main className="bg-bg grid min-h-dvh place-items-center p-8">
      <section className="rounded-card-lg bg-brand text-on-brand w-full max-w-md p-8">
        <h1 className="text-2xl font-bold">{t('webAppTitle')}</h1>
        <p className="mt-2 text-sm opacity-80">
          {formatDateLong(now, lang)} · <TimeText value={now} />
        </p>
        <Button className="mt-6 w-full" size="lg">
          {t('authSignIn')}
        </Button>
      </section>
      <PreferencesControls className="mt-6" />
    </main>
  )
}
