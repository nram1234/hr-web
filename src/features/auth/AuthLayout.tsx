import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleCheck } from 'lucide-react'
import { PreferencesControls } from '@/components/PreferencesControls'

/** Centered card for login / forgot / set password / no access (mobile Login.dc.html content, web width). */
export function AuthLayout({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="bg-bg flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 px-6 py-5">
        <span className="flex items-center gap-2.5">
          <span className="rounded-control bg-navy text-on-brand grid size-10 place-items-center" aria-hidden>
            <CircleCheck className="size-5" />
          </span>
          <b className="font-display text-[17px] font-semibold">{t('appName')}</b>
        </span>
        <PreferencesControls />
      </header>
      <main id="main" className="grid flex-1 place-items-center px-4 pb-16">
        <section className="rounded-card-lg border-bd bg-surface w-full max-w-[440px] border p-8 shadow-sm">
          <h1 className="text-[26px] leading-snug font-semibold">{title}</h1>
          {intro && <p className="text-tx2 mt-2 text-[15px] leading-relaxed">{intro}</p>}
          <div className="mt-7">{children}</div>
        </section>
      </main>
    </div>
  )
}
