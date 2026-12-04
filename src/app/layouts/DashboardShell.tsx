import { useState } from 'react'
import { Outlet } from 'react-router'
import * as Dialog from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { Menu } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { HR_NAV, SA_NAV } from './nav'
import { SkipLink } from './SkipLink'

/** HR / Super Admin shell: sidebar ≥1200 full, 800–1199 icon rail, <800 drawer. */
export function DashboardShell({ mode }: { mode: 'hr' | 'sa' }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const items = mode === 'sa' ? SA_NAV : HR_NAV
  return (
    <div className="bg-bg flex min-h-dvh">
      <SkipLink />
      <aside className="full:block sticky top-0 hidden h-dvh shrink-0">
        <Sidebar items={items} mode={mode} />
      </aside>
      <aside className="rail:block full:hidden sticky top-0 hidden h-dvh shrink-0">
        <Sidebar items={items} mode={mode} compact />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-sidebar text-on-sidebar rail:hidden flex h-14 items-center gap-3 px-4">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-label={t('navMainMenu')}
                className="rounded-control hover:bg-sidebar-active grid size-10 place-items-center"
              >
                <Menu className="size-5" aria-hidden />
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="bg-overlay/50 fixed inset-0 z-40" />
              <Dialog.Content className="fixed inset-y-0 start-0 z-50 shadow-xl">
                <Dialog.Title className="sr-only">{t('navMainMenu')}</Dialog.Title>
                <Dialog.Description className="sr-only">{t('navMainMenu')}</Dialog.Description>
                <Sidebar items={items} mode={mode} onNavigate={() => setOpen(false)} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <b className="font-display text-base font-semibold">{t('appName')}</b>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="rail:px-7 full:px-8 full:py-7 mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 px-4 py-6"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function HrShell() {
  return <DashboardShell mode="hr" />
}
export function SaShell() {
  return <DashboardShell mode="sa" />
}
