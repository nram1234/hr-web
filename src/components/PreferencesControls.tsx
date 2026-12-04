import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { setPreferences, usePreferences, type ThemePref } from '@/lib/preferences'

const THEMES: { value: ThemePref; key: string }[] = [
  { value: 'system', key: 'commonThemeSystem' },
  { value: 'light', key: 'commonThemeLight' },
  { value: 'dark', key: 'commonThemeDark' },
]

/** Language toggle + theme segmented control (persisted). */
export function PreferencesControls({ className }: { className?: string }) {
  const { t } = useTranslation()
  const prefs = usePreferences()
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <Button
        variant="outline"
        size="sm"
        lang={prefs.lang === 'ar' ? 'en' : 'ar'}
        aria-label={t('commonLanguage')}
        onClick={() => setPreferences({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })}
      >
        {t('commonLanguageToggle')}
      </Button>
      <div role="radiogroup" aria-label={t('commonTheme')} className="rounded-control bg-sunken flex p-1">
        {THEMES.map((th) => (
          <button
            key={th.value}
            type="button"
            role="radio"
            aria-checked={prefs.theme === th.value}
            onClick={() => setPreferences({ theme: th.value })}
            className={cn(
              'rounded-field text-tx2 h-8 px-3 text-sm',
              prefs.theme === th.value && 'bg-surface text-brand font-semibold',
            )}
          >
            {t(th.key)}
          </button>
        ))}
      </div>
    </div>
  )
}
