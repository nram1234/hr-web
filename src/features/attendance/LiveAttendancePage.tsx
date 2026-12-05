import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Select } from '@/components/Select'
import { useTenantTimezone, pick } from '@/features/session/useMe'
import { formatDateLong, localDateKey } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { TABS, useExceptions, useLiveRealtime, useRegularizations, useSites, type Tab } from './api'
import { LiveTab } from './LiveTab'
import { ExceptionsTab, MonthlyTab, RegularizationsTab } from './ReviewTabs'

const TAB_KEY: Record<Tab, string> = {
  live: 'attendanceTabLive',
  monthly: 'attendanceTabMonthly',
  regularizations: 'attendanceTabRegularizations',
  exceptions: 'attendanceTabExceptions',
}

/** الحضور — LiveAttendance.dc.html. URL: ?tab=live|monthly|regularizations|exceptions&site= */
export default function LiveAttendancePage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const tz = useTenantTimezone()
  const today = localDateKey(new Date(), tz)
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? '') ? (raw as Tab) : 'live'
  const siteId = params.get('site')
  const sites = useSites()
  const defaultSite = (sites.data?.find((s) => s.kind === 'branch') ?? sites.data?.[0])?.id
  const regs = useRegularizations()
  const exc = useExceptions()
  useLiveRealtime(today)

  const set = (k: 'tab' | 'site', v: string | null) => {
    const next = new URLSearchParams(params)
    if (v && !(k === 'tab' && v === 'live')) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const count: Partial<Record<Tab, number>> = {
    regularizations: regs.data?.rows.length,
    exceptions: exc.data?.rows.length,
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-display text-[28px] font-semibold">{t('attendanceTitle')}</h1>
          <span className="text-tx2 text-sm">{t('attendanceLiveSubtitle', { date: formatDateLong(today, lang) })}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label={t('attendanceTitle')} className="bg-sunken rounded-pill flex gap-0.5 p-1">
            {TABS.map((k) => (
              <button
                key={k}
                id={`tab-${k}`}
                role="tab"
                type="button"
                aria-selected={tab === k}
                aria-controls={`panel-${k}`}
                onClick={() => set('tab', k)}
                className={cn(
                  'rounded-pill h-8.5 px-4 text-[13px]',
                  tab === k ? 'bg-surface text-tx font-medium shadow-sm' : 'text-tx2 hover:text-tx',
                )}
              >
                {count[k] ? `${t(TAB_KEY[k])} · ${count[k]}` : t(TAB_KEY[k])}
              </button>
            ))}
          </div>
          {tab === 'live' && (
            <Select
              aria-label={t('webSitePicker')}
              value={siteId ?? defaultSite ?? ''}
              onChange={(e) => set('site', e.target.value || null)}
            >
              <option value="all">{t('commonAllBranches')}</option>
              {(sites.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {pick(lang, s.name_ar, s.name_en)}
                </option>
              ))}
            </Select>
          )}
        </div>
      </header>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-5">
        {tab === 'live' && <LiveTab today={today} timeZone={tz} sites={sites.data ?? []} siteId={siteId} />}
        {tab === 'monthly' && <MonthlyTab thisMonth={today.slice(0, 7)} />}
        {tab === 'regularizations' && <RegularizationsTab timeZone={tz} />}
        {tab === 'exceptions' && <ExceptionsTab timeZone={tz} sites={sites.data ?? []} />}
      </div>
    </>
  )
}
