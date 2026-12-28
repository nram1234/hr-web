import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { SetupNotice } from '@/features/setup/SetupNotice'
import { useTenantTimezone } from '@/features/session/useMe'
import { formatNumber, localDateKey } from '@/lib/format'
import { ROUTES } from '@/lib/auth'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { LEAVE_TABS, useLeaveQueue, type LeaveTab } from './api'
import { RequestsTab } from './RequestsTab'
import { BalancesTab, HolidaysTab } from './AdminTabs'

const TAB_KEY: Record<LeaveTab, string> = {
  requests: 'leavesTabRequests',
  balances: 'leavesTabBalances',
  holidays: 'leavesTabHolidays',
  policies: 'leavesTabPolicies',
}

/** الإجازات — HRLeaves.dc.html. URL: ?tab=requests|balances|holidays (policies → Settings). */
export default function HrLeavesPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const tz = useTenantTimezone()
  const today = localDateKey(new Date(), tz)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: LeaveTab = (LEAVE_TABS as readonly string[]).includes(raw ?? '') ? (raw as LeaveTab) : 'requests'
  const queue = useLeaveQueue(today)

  const go = (k: LeaveTab) => {
    if (k === 'policies') return navigate(`${ROUTES.hr}/settings?tab=leave_policies`)
    setParams(k === 'requests' ? {} : { tab: k }, { replace: true })
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-display text-[28px] font-semibold">{t('leavesTitle')}</h1>
          {queue.data && (
            <span className="text-tx2 text-sm">
              {t('leavesSubtitle', {
                pending: formatNumber(queue.data.requests.length, lang),
                today: formatNumber(queue.data.onLeaveToday, lang),
              })}
            </span>
          )}
        </div>
        <div role="tablist" aria-label={t('leavesTitle')} className="bg-sunken rounded-pill flex gap-0.5 p-1">
          {LEAVE_TABS.map((k) => (
            <button
              key={k}
              id={`tab-${k}`}
              role="tab"
              type="button"
              aria-selected={tab === k}
              aria-controls={k === 'policies' ? undefined : `panel-${k}`}
              onClick={() => go(k)}
              className={cn(
                'rounded-pill h-8.5 px-4 text-[13px]',
                tab === k ? 'bg-surface text-tx font-medium shadow-sm' : 'text-tx2 hover:text-tx',
              )}
            >
              {t(TAB_KEY[k])}
            </button>
          ))}
        </div>
      </header>
      {tab === 'holidays' && <SetupNotice />}
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-5">
        {tab === 'requests' && <RequestsTab today={today} queue={queue} />}
        {tab === 'balances' && <BalancesTab thisYear={Number(today.slice(0, 4))} />}
        {tab === 'holidays' && <HolidaysTab today={today} />}
      </div>
    </>
  )
}
