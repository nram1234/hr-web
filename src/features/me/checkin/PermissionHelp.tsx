import { useTranslation } from 'react-i18next'
import { browserFamily } from '@/lib/geolocation'

/** "How do I allow location?" per browser family. */
export function PermissionHelp() {
  const { t } = useTranslation()
  const fam = browserFamily()
  return (
    <details className="text-[13px]">
      <summary className="text-brand cursor-pointer font-semibold">{t('webPermHowTo')}</summary>
      <p className="text-tx mt-1.5 leading-relaxed">{t(`webPermHelp_${fam}`)}</p>
    </details>
  )
}
