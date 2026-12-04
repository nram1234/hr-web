import { useTranslation } from 'react-i18next'

export function SkipLink() {
  const { t } = useTranslation()
  return (
    <a
      href="#main"
      className="rounded-control bg-cta text-on-cta sr-only z-50 px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
    >
      {t('webSkipToContent')}
    </a>
  )
}
