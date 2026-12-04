import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Clock, Database, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/Alert'
import { toAppError } from '@/lib/errors'

/** Location consent (mobile LocationConsent copy). Shown before any browser permission prompt. */
export function ConsentCard({ onAccept, busy, error }: { onAccept: () => void; busy?: boolean; error?: unknown }) {
  const { t } = useTranslation()
  const [later, setLater] = useState(false)
  const rows = [
    { icon: Clock, title: t('webConsentWhenTitle'), body: t('webConsentWhenBody') },
    { icon: Database, title: t('webConsentWhatTitle'), body: t('webConsentWhatBody') },
    { icon: Eye, title: t('webConsentWhoTitle'), body: t('webConsentWhoBody') },
  ]
  return (
    <section
      aria-labelledby="consent-title"
      className="rounded-card-lg border-bd bg-surface flex flex-col gap-5 border p-7"
    >
      <span className="bg-tint text-brand grid size-12 place-items-center rounded-full" aria-hidden>
        <MapPin className="size-6" />
      </span>
      <div className="flex flex-col gap-2">
        <h2 id="consent-title" className="text-[22px] leading-snug font-semibold">
          {t('webConsentTitle')}
        </h2>
        <p className="text-tx2 text-[15px] leading-relaxed">{t('webConsentIntro')}</p>
      </div>
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.title} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
            <span className="rounded-control bg-sunken text-brand grid size-9 place-items-center" aria-hidden>
              <r.icon className="size-4.5" />
            </span>
            <div className="flex flex-col gap-0.5">
              <b className="text-sm font-semibold">{r.title}</b>
              <span className="text-tx2 text-sm leading-relaxed">{r.body}</span>
            </div>
          </li>
        ))}
      </ul>
      {error ? <Alert>{t(toAppError(error).key)}</Alert> : null}
      {later && <Alert kind="info">{t('webConsentLaterNote')}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="flex-1" onClick={onAccept} disabled={busy}>
          {t('webConsentAccept')}
        </Button>
        <Button size="lg" variant="outline" onClick={() => setLater(true)}>
          {t('webConsentLater')}
        </Button>
      </div>
    </section>
  )
}
