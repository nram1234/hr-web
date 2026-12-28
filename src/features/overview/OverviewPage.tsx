import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Download, MapPin } from 'lucide-react'
import { Card } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { Dot, type Tone } from '@/components/StatusChip'
import { QueryState, Skeleton } from '@/components/States'
import { Button } from '@/components/ui/button'
import { TimeText } from '@/components/TimeText'
import { toast } from '@/components/Toast'
import { SetupNotice } from '@/features/setup/SetupNotice'
import { pick, useTenantTimezone } from '@/features/session/useMe'
import { formatDateLong, formatNumber } from '@/lib/format'
import { useSession } from '@/features/auth/AuthProvider'
import { isHr, ROUTES } from '@/lib/auth'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import {
  KPI_ORDER,
  useOrgFilters,
  useTenantToday,
  useTenantTrend,
  workingNow,
  type Alert,
  type Filters,
  type Pending,
} from './api'
import { MissingCard } from './MissingCard'
import { TrendChart } from './TrendChart'

const BAR: Record<Tone, string> = {
  ok: 'bg-ok',
  late: 'bg-late',
  absent: 'bg-absent',
  leave: 'bg-leave',
  remote: 'bg-remote',
  field: 'bg-field',
  holiday: 'bg-holiday',
  brand: 'bg-brand',
}

export default function OverviewPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const tz = useTenantTimezone()
  const session = useSession()
  const [params, setParams] = useSearchParams()
  const filters: Filters = { branch: params.get('branch'), department: params.get('department') }
  const setFilter = (k: keyof Filters, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const org = useOrgFilters()
  const today = useTenantToday(filters)
  const trend = useTenantTrend(filters)
  const [exporting, setExporting] = useState(false)

  const onExport = async () => {
    if (!today.data) return
    setExporting(true)
    try {
      const { exportOverview } = await import('./exportExcel')
      await exportOverview(today.data, trend.data ?? [], t, lang)
    } catch {
      toast.error(t('errUnexpected'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-display text-[28px] font-semibold">{t('overviewTitle')}</h1>
          <span className="text-tx2 text-sm">
            {today.data ? (
              <>
                {formatDateLong(today.data.date, lang)} · {t('commonLastUpdated', { time: '' })}
                <TimeText value={today.dataUpdatedAt} timeZone={tz} />
              </>
            ) : (
              <Skeleton className="h-4 w-56" />
            )}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select
            aria-label={t('commonAllBranches')}
            value={filters.branch ?? ''}
            onChange={(e) => setFilter('branch', e.target.value)}
            className="w-auto min-w-40"
          >
            <option value="">{t('commonAllBranches')}</option>
            {org.data?.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {pick(lang, b.name_ar, b.name_en)}
              </option>
            ))}
          </Select>
          <Select
            aria-label={t('commonAllDepartments')}
            value={filters.department ?? ''}
            onChange={(e) => setFilter('department', e.target.value)}
            className="w-auto min-w-40"
          >
            <option value="">{t('commonAllDepartments')}</option>
            {org.data?.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {pick(lang, d.name_ar, d.name_en)}
              </option>
            ))}
          </Select>
          <Button onClick={() => void onExport()} disabled={!today.data || exporting}>
            <Download className="size-4" aria-hidden /> {t('commonExportExcel')}
          </Button>
        </div>
      </header>
      <SetupNotice />

      <QueryState query={today}>
        {(d) => {
          const working = workingNow(d.counts)
          const kpis = KPI_ORDER.map((k) => ({ ...k, n: d.counts[k.key] ?? 0 }))
          return (
            <>
              <section
                aria-label={t('webOverviewNow')}
                className="rounded-card-lg bg-navy text-on-sidebar flex flex-wrap items-end gap-x-10 gap-y-5 px-7 py-6.5"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-sidebar-soft text-[13px]">
                    {t('webOverviewWorkingNow')} · {formatDateLong(d.date, lang)}
                  </span>
                  <b className="num font-display text-[72px] leading-[.9] font-extrabold tracking-tight md:text-[88px]">
                    {formatNumber(working, lang)}
                    <span className="text-sidebar-muted text-2xl font-medium"> / {formatNumber(d.total, lang)}</span>
                  </b>
                </div>
                <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-3.5">
                  {d.counts.weekend + d.counts.holiday > 0 && (
                    <span className="text-sidebar-soft text-sm">
                      {t(d.counts.holiday > d.counts.weekend ? 'webOverviewOffHoliday' : 'webOverviewOffWeekend', {
                        n: formatNumber(d.counts.weekend + d.counts.holiday, lang),
                      })}
                    </span>
                  )}
                  <div
                    role="img"
                    aria-label={t('webOverviewDistribution')}
                    className="flex h-3.5 gap-[3px] overflow-hidden rounded-full"
                  >
                    {kpis
                      .filter((k) => k.n > 0)
                      .map((k) => (
                        <span key={k.key} className={BAR[k.tone]} style={{ flex: k.n }} />
                      ))}
                  </div>
                  <ul className="flex flex-wrap gap-x-5.5 gap-y-2">
                    {kpis.map((k) => (
                      <li key={k.key} className="flex items-center gap-1.5 text-[13px]">
                        <Dot tone={k.tone} />
                        <span className="text-sidebar-soft">{t(k.label)}</span>
                        <b className="num text-base">{formatNumber(k.n, lang)}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              <div className="flex flex-wrap gap-5">
                <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-5">
                  <Card
                    title={t('webOverviewByBranch')}
                    actions={
                      <Link
                        to={`${ROUTES.hr}/attendance`}
                        className="text-brand text-[13px] font-medium hover:underline"
                      >
                        {t('overviewOpenFullMap')}
                      </Link>
                    }
                  >
                    {d.by_branch.length === 0 ? (
                      <p className="text-tx2 text-sm">{t('commonEmpty')}</p>
                    ) : (
                      <ul className="flex flex-col">
                        {d.by_branch.map((b) => (
                          <li
                            key={b.branch_id}
                            className="border-bd grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t py-3.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_auto]"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span className="bg-tint text-brand grid size-9 shrink-0 place-items-center rounded-[10px]">
                                <MapPin className="size-4.5" aria-hidden />
                              </span>
                              <span className="flex min-w-0 flex-col">
                                <b className="text-sm font-semibold break-words sm:truncate">
                                  {pick(lang, b.name_ar, b.name_en)}
                                </b>
                                <span className="text-tx2 text-xs">
                                  {t('overviewOfEmployees', { n: formatNumber(b.total, lang) })}
                                </span>
                              </span>
                            </span>
                            <span
                              className="bg-sunken col-span-2 row-start-2 flex h-2 overflow-hidden rounded-full sm:col-span-1 sm:row-start-1"
                              aria-hidden
                            >
                              <span className="bg-ok" style={{ flex: b.on_site }} />
                              <span style={{ flex: Math.max(0, b.total - b.on_site) }} />
                            </span>
                            <b className="num col-start-2 row-start-1 min-w-10 text-end text-xl sm:col-start-3">
                              {formatNumber(b.on_site, lang)}
                            </b>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                  {isHr(session) && <MissingCard today={d.date} />}
                </div>
                <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
                  <Card
                    title={t('overviewAlerts')}
                    actions={
                      d.alerts.length > 0 && (
                        <span className="text-tx2 text-xs">
                          {t('overviewAlertsNew', { n: formatNumber(d.alerts.length, lang) })}
                        </span>
                      )
                    }
                  >
                    {d.alerts.length === 0 ? (
                      <p className="text-tx2 text-sm">{t('overviewNoAlerts')}</p>
                    ) : (
                      <ul className="flex flex-col gap-2.5">
                        {d.alerts.map((a, i) => (
                          <AlertRow key={`${a.type}-${a.employee_id}-${i}`} a={a} tz={tz} />
                        ))}
                      </ul>
                    )}
                  </Card>
                  <PendingCard p={d.pending} />
                </div>
              </div>
            </>
          )
        }}
      </QueryState>

      <Card title={t('overviewTrend')} actions={<Legend />}>
        <QueryState query={trend}>{(rows) => <TrendChart data={rows} />}</QueryState>
      </Card>
    </>
  )
}

function Legend() {
  const { t } = useTranslation()
  return (
    <span className="text-tx2 flex gap-3.5 text-xs">
      <span className="flex items-center gap-1.5">
        <span className="bg-brand size-2.5 rounded-[3px]" aria-hidden />
        {t('statusOnTime')}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="bg-late size-2.5 rounded-[3px]" aria-hidden />
        {t('statusLate')}
      </span>
    </span>
  )
}

const ALERT: Record<string, { title: string; body: string; tone: string; dot: Tone }> = {
  mock_location: {
    title: 'overviewAlertMock',
    body: 'overviewAlertMockBody',
    tone: 'bg-absent-bg text-absent-tx',
    dot: 'absent',
  },
  repeated_absence: {
    title: 'overviewAlertAbsence',
    body: 'overviewAlertAbsenceBody',
    tone: 'bg-late-bg text-late-tx',
    dot: 'late',
  },
  device_change: { title: 'overviewAlertDevice', body: 'overviewAlertDeviceBody', tone: 'bg-bg text-tx', dot: 'brand' },
  web_unusual: {
    title: 'webAlertWebUnusual',
    body: 'webAlertWebUnusualBody',
    tone: 'bg-late-bg text-late-tx',
    dot: 'late',
  },
}

function AlertRow({ a, tz }: { a: Alert; tz: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const m = ALERT[a.type] ?? { title: a.type, body: '', tone: 'bg-bg text-tx', dot: 'holiday' as Tone }
  const time = a.at
    ? new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: tz,
      }).format(new Date(a.at))
    : ''
  return (
    <li>
      <Link
        to={`${ROUTES.hr}/employees/${a.employee_id}`}
        className={cn('rounded-control flex gap-2.5 px-3 py-2.5 hover:opacity-90', m.tone)}
      >
        <Dot tone={m.dot} className="mt-1.5" />
        <span className="flex flex-col gap-0.5">
          <b className="text-[13px] font-medium">{t(m.title)}</b>
          {m.body && (
            <span className="text-tx2 text-xs leading-normal">
              {t(m.body, {
                name: pick(lang, a.full_name_ar, a.full_name_en),
                n: formatNumber(a.count ?? 0, lang),
                time,
              })}
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

function PendingCard({ p }: { p: Pending }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const rows = [
    { key: 'overviewPendingLeaves', n: p.leaves ?? 0, to: `${ROUTES.hr}/leaves` },
    {
      key: 'overviewPendingRegularizations',
      n: p.regularizations ?? 0,
      to: `${ROUTES.hr}/attendance?tab=regularizations`,
    },
    { key: 'overviewPendingExceptions', n: p.exceptions ?? 0, to: `${ROUTES.hr}/attendance?tab=exceptions` },
    { key: 'overviewPendingTimesheets', n: p.timesheets ?? 0, to: `${ROUTES.hr}/projects` },
    ...(p.devices !== null && p.devices !== undefined
      ? [{ key: 'overviewPendingDevices', n: p.devices, to: `${ROUTES.hr}/employees` }]
      : []),
  ]
  return (
    <Card
      title={t('overviewPending')}
      actions={
        <Link to={`${ROUTES.hr}/leaves`} className="text-brand text-[13px] font-medium hover:underline">
          {t('commonAll')}
        </Link>
      }
    >
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.key} className="border-bd border-t first:border-0">
            <Link to={r.to} className="flex justify-between gap-2 py-2 text-[13px] hover:underline">
              <span>{t(r.key)}</span>
              <span className="num text-tx2">{formatNumber(r.n, lang)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
