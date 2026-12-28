import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Card } from '@/components/PageHeader'
import { ErrorState } from '@/components/States'
import { Dot } from '@/components/StatusChip'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useMissing } from './missing'

/** HR: what is missing or waiting too long, each line opens the place to fix it. Nothing to fix → no card. */
export function MissingCard({ today }: { today: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const { lines, error, retry } = useMissing(today)
  if (!error && lines.length === 0) return null
  return (
    <Card title={t('webMissingTitle')}>
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : (
        <>
          <p className="text-tx2 text-xs">{t('webMissingIntro')}</p>
          <ul className="flex flex-col">
            {lines.map((l) => (
              <li key={l.key} className="border-bd border-t first:border-0">
                <Link to={l.to} className="flex items-start justify-between gap-2 py-2 text-[13px] hover:underline">
                  <span className="flex gap-2">
                    <Dot tone="late" className="mt-1.5" />
                    {t(l.key)}
                  </span>
                  {l.n !== null && <span className="num text-tx2">{formatNumber(l.n, lang)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
