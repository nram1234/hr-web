import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useSession } from '@/features/auth/AuthProvider'
import { isHr, ROUTES } from '@/lib/auth'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useSetup } from './api'

/** HR of a company that isn't ready yet: how far it is and the way (back) to the steps. Gone once it is ready. */
export function SetupNotice() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const hr = isHr(useSession())
  const { data } = useSetup()
  if (!hr || !data || data.ready) return null
  return (
    <section
      aria-label={t('webSetupTitle')}
      className="rounded-card bg-late-bg text-late-tx flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"
    >
      <span>
        <b className="font-semibold">{t('webSetupTitle')}</b> ·{' '}
        {t('webSetupProgress', { done: formatNumber(data.done, lang), total: formatNumber(data.total, lang) })}
      </span>
      <Link to={`${ROUTES.hr}/setup`} className="font-medium underline">
        {t('webSetupGo')}
      </Link>
    </section>
  )
}
