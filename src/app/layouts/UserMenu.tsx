import * as Menu from '@radix-ui/react-dropdown-menu'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Check, LogOut, Languages, Clock, LayoutGrid, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { canUseDashboard } from '@/lib/auth'
import { setPreferences, usePreferences, type ThemePref } from '@/lib/preferences'

const item =
  'flex h-10 cursor-pointer items-center gap-2.5 rounded-field px-3 text-sm text-tx outline-none data-[highlighted]:bg-sunken'

/** Account menu: my account, language, theme, switch area (HR ⇄ my attendance), sign out. */
export function UserMenu({ trigger, area }: { trigger: ReactNode; area: 'hr' | 'me' | 'sa' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { session, signOut } = useAuth()
  const prefs = usePreferences()
  const themes: { v: ThemePref; k: string }[] = [
    { v: 'system', k: 'commonThemeSystem' },
    { v: 'light', k: 'commonThemeLight' },
    { v: 'dark', k: 'commonThemeDark' },
  ]
  return (
    <Menu.Root dir={prefs.lang === 'ar' ? 'rtl' : 'ltr'}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          sideOffset={8}
          align="end"
          className="rounded-card border-bd bg-surface z-50 min-w-56 border p-1.5 shadow-lg"
        >
          <Menu.Item className={item} onSelect={() => navigate(`/${area}/account`)}>
            <UserRound className="size-4" aria-hidden /> {t('webAccountTitle')}
          </Menu.Item>
          {area === 'hr' && session?.employeeId && (
            <Menu.Item className={item} onSelect={() => navigate('/me')}>
              <Clock className="size-4" aria-hidden /> {t('webNavMyAttendance')}
            </Menu.Item>
          )}
          {area === 'me' && session && canUseDashboard(session) && (
            <Menu.Item className={item} onSelect={() => navigate('/hr')}>
              <LayoutGrid className="size-4" aria-hidden /> {t('webNavHrDashboard')}
            </Menu.Item>
          )}
          <Menu.Item className={item} onSelect={() => setPreferences({ lang: prefs.lang === 'ar' ? 'en' : 'ar' })}>
            <Languages className="size-4" aria-hidden />
            <span lang={prefs.lang === 'ar' ? 'en' : 'ar'}>{t('commonLanguageToggle')}</span>
          </Menu.Item>
          <Menu.Label className="text-tx3 px-3 pt-2 pb-1 text-xs">{t('commonTheme')}</Menu.Label>
          <Menu.RadioGroup value={prefs.theme} onValueChange={(v) => setPreferences({ theme: v as ThemePref })}>
            {themes.map((th) => (
              <Menu.RadioItem key={th.v} value={th.v} className={item}>
                <span className="grid size-4 place-items-center">
                  <Menu.ItemIndicator>
                    <Check className="size-4" aria-hidden />
                  </Menu.ItemIndicator>
                </span>
                {t(th.k)}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          <Menu.Separator className="bg-bd my-1 h-px" />
          <Menu.Item className={item} onSelect={() => void signOut()}>
            <LogOut className="size-4" aria-hidden /> {t('commonSignOut')}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
