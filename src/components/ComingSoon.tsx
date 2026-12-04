import { useTranslation } from 'react-i18next'
import { Hourglass } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'

export function ComingSoon({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t(titleKey)} />
      <div className="rounded-card-lg border-bd bg-surface flex flex-col items-center gap-2 border px-6 py-16 text-center">
        <span className="bg-sunken text-tx2 grid size-12 place-items-center rounded-full" aria-hidden>
          <Hourglass className="size-6" />
        </span>
        <b className="text-base font-semibold">{t('navComingSoon')}</b>
      </div>
    </>
  )
}
