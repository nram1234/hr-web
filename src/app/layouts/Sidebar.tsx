import { NavLink } from 'react-router'
import { useTranslation } from 'react-i18next'
import { CircleCheck } from 'lucide-react'
import { useMe, initials, pick } from '@/features/session/useMe'
import { Skeleton } from '@/components/States'
import { usePreferences } from '@/lib/preferences'
import { useSession } from '@/features/auth/AuthProvider'
import { isExecutive, isHr } from '@/lib/auth'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { NavItem } from './nav'
import { UserMenu } from './UserMenu'
import { useNavBadges } from './useNavBadges'

/** Navy sidebar (Sidebar.dc.html). compact = icon rail. */
export function Sidebar({
  items,
  mode,
  compact = false,
  onNavigate,
}: {
  items: NavItem[]
  mode: 'hr' | 'sa'
  compact?: boolean
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const me = useMe().data
  const badges = useNavBadges().data ?? {}
  const name = mode === 'sa' ? t('navProductTeam') : pick(lang, me?.nameAr, me?.nameEn)
  const company = mode === 'sa' ? t('navSaPanel') : pick(lang, me?.tenant?.name, me?.tenant?.nameEn)
  const role =
    mode === 'sa'
      ? t('roleSuperAdmin')
      : isHr(session)
        ? t(session.roles.includes('company_admin') ? 'roleCompanyAdmin' : 'roleHr')
        : isExecutive(session)
          ? t('roleExecutive')
          : ''

  return (
    <nav
      aria-label={t('navMainMenu')}
      className={cn(
        'bg-sidebar text-on-sidebar flex h-full flex-col gap-5 py-6',
        compact ? 'w-19 items-center px-2.5' : 'w-66 px-4',
      )}
    >
      <div className={cn('flex items-center gap-2.5', !compact && 'px-1.5')}>
        <span className="bg-coral text-navy grid size-9.5 shrink-0 place-items-center rounded-full" aria-hidden>
          <CircleCheck className="size-5" />
        </span>
        {!compact && (
          <span className="flex min-w-0 flex-col">
            <b className="font-display text-base font-semibold">{t('appName')}</b>
            <span className="text-sidebar-muted truncate text-xs">{company}</span>
          </span>
        )}
      </div>
      <ul className="flex w-full flex-col gap-1">
        {items.map((it) => {
          const badge = it.badge ? badges[it.badge] : undefined
          const label = t(it.key)
          return (
            <li key={it.to}>
              <NavLink
                to={it.to}
                end={it.end}
                onClick={onNavigate}
                title={compact ? label : undefined}
                aria-label={compact ? label : undefined}
                className={({ isActive }) =>
                  cn(
                    'group rounded-control text-sidebar-muted hover:bg-sidebar-active/60 hover:text-on-sidebar flex h-11 items-center gap-3 text-sm',
                    compact ? 'justify-center' : 'px-3',
                    isActive && 'bg-on-sidebar/10 text-on-sidebar font-medium',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {!compact && (
                      <span
                        aria-hidden
                        className={cn('-ms-1 size-2 shrink-0 rounded-full', isActive ? 'bg-coral' : 'bg-transparent')}
                      />
                    )}
                    <it.icon className="size-5 shrink-0" aria-hidden />
                    {!compact && <span className="flex-1 truncate">{label}</span>}
                    {!compact && badge ? (
                      <span className="num text-sidebar-muted text-xs font-medium">{formatNumber(badge, lang)}</span>
                    ) : null}
                  </>
                )}
              </NavLink>
            </li>
          )
        })}
      </ul>
      <UserMenu
        area={mode}
        trigger={
          <button
            type="button"
            className={cn(
              'rounded-control bg-sidebar-active mt-auto flex items-center gap-2.5 text-start',
              compact ? 'size-12 justify-center' : 'w-full p-3',
            )}
            aria-label={compact ? `${name} — ${t('webAccountMenu')}` : t('webAccountMenu')}
          >
            <span className="bg-sidebar-soft text-navy grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold">
              {mode === 'sa' ? 'SA' : initials(name)}
            </span>
            {!compact && (
              <span className="flex min-w-0 flex-1 flex-col">
                {name ? (
                  <b className="truncate text-[13px] font-medium">{name}</b>
                ) : (
                  <Skeleton className="bg-on-sidebar/20 h-3.5 w-28" />
                )}
                <span className="text-sidebar-muted truncate text-xs">{role}</span>
              </span>
            )}
          </button>
        }
      />
    </nav>
  )
}
