import { NavLink, Outlet } from 'react-router'
import { useTranslation } from 'react-i18next'
import { CircleCheck } from 'lucide-react'
import { useMe, initials, pick } from '@/features/session/useMe'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { ME_NAV } from './nav'
import { UserMenu } from './UserMenu'
import { SkipLink } from './SkipLink'
import { useUnreadCount } from './useUnreadCount'

/** Employee portal: navy top bar (WebCheckIn.dc.html). <800: nav moves to a scrollable second row. */
export function EmployeeShell() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const me = useMe().data
  const unread = useUnreadCount()
  const name = pick(lang, me?.nameAr, me?.nameEn)
  const sub = [me?.jobTitle, pick(lang, me?.departmentAr, me?.departmentEn)].filter(Boolean).join(' · ')

  const nav = (
    <ul className="flex gap-1">
      {ME_NAV.map((it) => (
        <li key={it.to}>
          <NavLink
            to={it.to}
            end={it.end}
            className={({ isActive }) =>
              cn(
                'text-sidebar-muted hover:text-on-sidebar flex h-10 items-center gap-2 rounded-[10px] px-3.5 text-sm whitespace-nowrap',
                isActive && 'bg-on-sidebar/10 text-on-sidebar',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span aria-hidden className={cn('size-1.5 rounded-full', isActive ? 'bg-coral' : 'bg-transparent')} />
                {t(it.key)}
                {it.badge === 'notifications' && unread > 0 && (
                  <span
                    className="num rounded-pill bg-coral text-navy grid h-5 min-w-5 place-items-center px-1 text-[11px]"
                    aria-label={t('webUnreadCount', { n: unread })}
                  >
                    {unread}
                  </span>
                )}
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="bg-bg flex min-h-dvh flex-col">
      <SkipLink />
      <header className="bg-navy text-on-sidebar">
        <div className="rail:px-8 flex h-17 items-center gap-6 px-4">
          <span className="flex items-center gap-2.5">
            <span className="bg-coral text-navy grid size-8.5 place-items-center rounded-full" aria-hidden>
              <CircleCheck className="size-5" />
            </span>
            <b className="font-display text-[17px] font-semibold">
              {pick(lang, me?.tenant?.name, me?.tenant?.nameEn) || t('appName')}
            </b>
          </span>
          <nav aria-label={t('webNavPortal')} className="rail:block hidden flex-1">
            {nav}
          </nav>
          <UserMenu
            area="me"
            trigger={
              <button
                type="button"
                className="rounded-control hover:bg-sidebar-active rail:ms-0 ms-auto flex items-center gap-2.5 p-1 text-start text-sm"
                aria-label={t('webAccountMenu')}
              >
                <span className="bg-sidebar-active grid size-9 place-items-center rounded-full font-semibold">
                  {name ? initials(name) : ''}
                </span>
                <span className="hidden flex-col leading-tight md:flex">
                  <b className="font-semibold">{name}</b>
                  <span className="text-sidebar-muted text-xs">{sub}</span>
                </span>
              </button>
            }
          />
        </div>
        <nav aria-label={t('webNavPortal')} className="rail:hidden overflow-x-auto px-3 pb-2">
          {nav}
        </nav>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="rail:px-8 rail:pt-7 rail:pb-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6"
      >
        <Outlet />
      </main>
    </div>
  )
}
