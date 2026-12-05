import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { useSession } from '@/features/auth/AuthProvider'
import { useMe } from '@/features/session/useMe'
import { isReadOnly } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { SETTINGS_TABS, type SettingsTab } from './api'
import { SitesEditor } from './SitesEditor'
import { SettingsPanel } from './panels'

const TAB_KEY: Record<SettingsTab, string> = {
  sites: 'settingsTabSites',
  shifts: 'settingsTabShifts',
  leave_policies: 'settingsTabLeavePolicies',
  criteria: 'settingsTabCriteria',
  roles: 'settingsTabRoles',
  anti_cheat: 'settingsTabAntiCheat',
  audit: 'settingsTabAudit',
  company: 'settingsTabCompany',
}

/** الإعدادات — Settings.dc.html. URL: ?tab=<tab>&site=<id|new> */
export default function SettingsPage() {
  const { t } = useTranslation()
  const session = useSession()
  const readOnly = isReadOnly(session)
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: SettingsTab = (SETTINGS_TABS as readonly string[]).includes(raw ?? '') ? (raw as SettingsTab) : 'sites'
  const go = (next: Record<string, string>) => setParams(next, { replace: true })

  return (
    <>
      <header className="flex flex-col gap-0.5">
        <h1 className="font-display text-[28px] font-semibold">{t('settingsTitle')}</h1>
        <span className="text-tx2 text-sm">{t('settingsSubtitle', { tenant: me.data?.tenant?.name ?? '' })}</span>
      </header>
      <div role="tablist" aria-label={t('settingsTitle')} className="border-bd flex gap-1 overflow-x-auto border-b">
        {SETTINGS_TABS.map((k) => (
          <button
            key={k}
            id={`tab-${k}`}
            role="tab"
            type="button"
            aria-selected={tab === k}
            aria-controls={`panel-${k}`}
            onClick={() => go(k === 'sites' ? {} : { tab: k })}
            className={cn(
              '-mb-px border-b-2 px-3.5 py-2.5 text-sm whitespace-nowrap',
              tab === k ? 'border-brand text-brand font-medium' : 'text-tx2 hover:text-tx border-transparent',
            )}
          >
            {t(TAB_KEY[k])}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-5">
        {tab === 'sites' ? (
          <SitesEditor siteId={params.get('site')} onSelect={(id) => go(id ? { site: id } : {})} readOnly={readOnly} />
        ) : (
          <SettingsPanel tab={tab} readOnly={readOnly} />
        )}
      </div>
    </>
  )
}
