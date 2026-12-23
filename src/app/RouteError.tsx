import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useRouteError } from 'react-router'
import { AlertTriangle, Compass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isChunkError, shouldAutoReload } from './chunkError'

function Screen({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action: ReactNode }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <span className="bg-sunken text-tx2 grid size-12 place-items-center rounded-full" aria-hidden>
        {icon}
      </span>
      <h1 className="font-display text-xl font-semibold">{title}</h1>
      <p className="text-tx2 max-w-md text-sm leading-relaxed">{body}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>
    </div>
  )
}

function HomeLink() {
  const { t } = useTranslation()
  // a full load: "/" sends each person to their own home, and clears whatever broke
  return (
    <a href="/" className="text-brand self-center px-3 text-sm font-semibold hover:underline">
      {t('webGoHome')}
    </a>
  )
}

/** Anything a page throws while loading or rendering. */
export function RouteError({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const { t } = useTranslation()
  const error = useRouteError()
  const chunk = isChunkError(error)
  const offline = chunk && navigator.onLine === false
  useEffect(() => {
    if (shouldAutoReload(error)) reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per error
  }, [error])
  return (
    <div role="alert">
      <Screen
        icon={<AlertTriangle className="size-6" />}
        title={t(offline ? 'errOffline' : chunk ? 'webNewVersionTitle' : 'commonErrorTitle')}
        body={t(offline ? 'webOfflinePageBody' : chunk ? 'webNewVersionBody' : 'webPageCrashedBody')}
        action={
          <>
            <Button onClick={reload}>{t('webReloadPage')}</Button>
            <HomeLink />
          </>
        }
      />
    </div>
  )
}

export function NotFound() {
  const { t } = useTranslation()
  return (
    <Screen
      icon={<Compass className="size-6" />}
      title={t('webNotFoundTitle')}
      body={t('webNotFoundBody')}
      action={
        <Link to="/" className="text-brand text-sm font-semibold hover:underline">
          {t('webGoHome')}
        </Link>
      }
    />
  )
}
