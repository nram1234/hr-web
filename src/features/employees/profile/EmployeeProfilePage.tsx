import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'
import { Card } from '@/components/PageHeader'
import { StatusChip, ChannelBadge } from '@/components/StatusChip'
import { QueryState, EmptyState } from '@/components/States'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { initials, pick, useTenantTimezone } from '@/features/session/useMe'
import { formatDateLong, formatDateShort, formatMonth, formatNumber, formatTimeParts, localDateKey } from '@/lib/format'
import { ROUTES, isReadOnly } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { REQ_STATUS } from '@/features/me/leaves/status'
import { DOW_KEYS } from '../form'
import { shiftLabel } from '../format'
import { EmployeeFormDialog } from '../EmployeeFormDialog'
import { useProfile, type LogRow, type Profile } from './api'
import { DeviceActions, ExtraTab } from './ProfileTabsMore'
import { EXTRA_TABS } from './tabs'

const BASE_TABS = ['overview', 'attendance', 'leaves'] as const
const TAB_KEY: Record<string, string> = {
  overview: 'profileTabOverview',
  attendance: 'profileTabAttendance',
  leaves: 'profileTabLeaves',
  projects: 'profileTabProjects',
  evaluations: 'profileTabEvaluations',
  audit: 'profileTabAudit',
}
const METHOD_KEY: Record<string, string> = {
  gps: 'webMethodGps',
  wifi: 'webMethodWifi',
  qr: 'webMethodQr',
  manual: 'webMethodManual',
}
const TYPE_KEY: Record<string, string> = {
  office: 'workTypeOffice',
  remote: 'workTypeRemote',
  field: 'workTypeField',
  hybrid: 'workTypeHybrid',
}

export default function EmployeeProfilePage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const tz = useTenantTimezone()
  const today = localDateKey(new Date(), tz)
  const q = useProfile(id, today)
  const readOnly = isReadOnly(useSession())
  const [params, setParams] = useSearchParams()
  const tabs = [...BASE_TABS, ...EXTRA_TABS]
  const tab = (tabs as readonly string[]).includes(params.get('tab') ?? '') ? params.get('tab')! : 'attendance'
  const [editing, setEditing] = useState(false)

  // an address with an unknown or malformed id is a wrong link, not a failure
  if (q.error && ['PGRST116', '22P02'].includes(toAppError(q.error).code ?? ''))
    return (
      <EmptyState
        title={t('webEmpNotFound')}
        body={t('webEmpNotFoundBody')}
        action={
          <Link to={`${ROUTES.hr}/employees`} className="text-brand text-sm font-semibold hover:underline">
            {t('employeesTitle')}
          </Link>
        }
      />
    )

  return (
    <QueryState query={q}>
      {(p) => {
        const e = p.employee
        const name = pick(lang, e.full_name_ar, e.full_name_en)
        return (
          <>
            <nav aria-label={t('webBreadcrumb')} className="text-tx2 text-[13px]">
              <Link to={`${ROUTES.hr}/employees`} className="text-brand hover:underline">
                {t('employeesTitle')}
              </Link>{' '}
              / <span aria-current="page">{name}</span>
            </nav>
            <ProfileHeader
              p={p}
              tz={tz}
              actions={
                !readOnly && (
                  <>
                    <DeviceActions employeeId={id} device={p.device} pending={p.pendingDevice} />
                    <Button variant="outline" onClick={() => setEditing(true)}>
                      {t('profileEdit')}
                    </Button>
                  </>
                )
              }
            />
            <div role="tablist" aria-label={name} className="border-bd flex gap-1 overflow-x-auto border-b">
              {tabs.map((k) => (
                <button
                  key={k}
                  role="tab"
                  id={`tab-${k}`}
                  aria-selected={tab === k}
                  aria-controls={`panel-${k}`}
                  onClick={() => setParams({ tab: k }, { replace: true })}
                  className={cn(
                    '-mb-px border-b-2 px-4 py-2.5 text-sm whitespace-nowrap',
                    tab === k ? 'border-brand text-brand font-semibold' : 'text-tx2 hover:text-tx border-transparent',
                  )}
                >
                  {t(TAB_KEY[k]!)}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-5">
              {tab === 'overview' && <OverviewTab p={p} />}
              {tab === 'attendance' && <AttendanceTab p={p} tz={tz} today={today} />}
              {tab === 'leaves' && <LeavesTab p={p} />}
              {(EXTRA_TABS as readonly string[]).includes(tab) && (
                <ExtraTab tab={tab as (typeof EXTRA_TABS)[number]} employeeId={e.id} />
              )}
            </div>
            {editing && <EmployeeFormDialog id={e.id} onClose={() => setEditing(false)} />}
          </>
        )
      }}
    </QueryState>
  )
}

function ProfileHeader({ p, tz, actions }: { p: Profile; tz: string; actions: ReactNode }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const e = p.employee
  const name = pick(lang, e.full_name_ar, e.full_name_en)
  const todayStatus =
    e.status === 'invited' ? 'invited' : !p.today || p.today.status === 'pending' ? 'not_yet' : p.today.status
  const firstIn = p.today?.first_in ? formatTimeParts(p.today.first_in, lang, tz).time : null
  const hybridOffice =
    e.work_type === 'hybrid' && e.hybrid_schedule
      ? DOW_KEYS.map((k, i) => (e.hybrid_schedule![k] === 'office' ? i : -1)).filter((i) => i >= 0)
      : []
  const day = (i: number) =>
    new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 11, 6 + i, 12)),
    )
  const meta = [
    [e.job_title, e.department && pick(lang, e.department.name_ar, e.department.name_en)].filter(Boolean).join(' · '),
    e.manager && t('profileManager', { name: pick(lang, e.manager.full_name_ar, e.manager.full_name_en) }),
    e.work_type === 'hybrid' && hybridOffice.length
      ? `${t('workTypeHybrid')}: ${t('employeesHybridOffice')} ${hybridOffice.map(day).join('، ')}`
      : t(TYPE_KEY[e.work_type] ?? e.work_type),
    e.shift && shiftLabel(e.shift, lang),
    e.hired_at && t('profileHiredSince', { date: formatDateLong(e.hired_at, lang) }),
    e.ended_on && t('profileEndedOn', { date: formatDateLong(e.ended_on, lang) }),
  ].filter(Boolean) as string[]
  return (
    <section className="rounded-card-lg border-bd bg-surface flex flex-wrap items-center gap-5 border p-5">
      <span
        className="bg-tint text-brand font-display grid size-16 shrink-0 place-items-center rounded-full text-xl font-semibold"
        aria-hidden
      >
        {initials(name)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-semibold">{name}</h1>
          {e.status === 'terminated' ? (
            <StatusChip tone="holiday" label={t('employeesStatusTerminated')} />
          ) : (
            <StatusChip status={todayStatus} />
          )}
          {firstIn && todayStatus !== 'invited' && <span className="num text-tx2 text-sm">{firstIn}</span>}
        </div>
        <div className="text-tx2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {meta.map((m) => (
            <span key={m}>{m}</span>
          ))}
          {e.employee_no && (
            <span className="num rounded-pill bg-sunken px-2" dir="ltr">
              {e.employee_no}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </section>
  )
}

function Stat({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="rounded-control bg-sunken/60 flex flex-col gap-1 px-4 py-3">
      <span className="text-tx2 text-xs">{k}</span>
      <b className="num font-display text-lg">{v}</b>
    </div>
  )
}

function Stats({ p }: { p: Profile }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
  const month = formatMonth(localDateKey(new Date()).slice(0, 7), lang).split(' ')[0]
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat k={t('profileStatDays', { month })} v={formatNumber(p.stats.presentDays, lang)} />
      <Stat
        k={t('profileStatLate')}
        v={
          <span dir="auto">
            {`${formatNumber(p.stats.lateDays, lang)} · ${t('commonMinutesShort', { n: p.stats.lateMinutes })}`}
          </span>
        }
      />
      <Stat k={t('profileStatOvertime')} v={hm(p.stats.overtimeMinutes)} />
      <Stat k={t('profileStatProjectHours')} v={formatNumber(Math.round(p.stats.projectMinutes / 60), lang)} />
    </div>
  )
}

function AttendanceTab({ p, tz, today }: { p: Profile; tz: string; today: string }) {
  const { t } = useTranslation()
  return (
    <Card
      title={t('profileRecentCheckins')}
      actions={<span className="text-tx2 text-xs">{t('profilePrivacyNote')}</span>}
    >
      <Stats p={p} />
      {p.log.length === 0 ? <EmptyState /> : <LogTable rows={p.log} tz={tz} today={today} />}
    </Card>
  )
}

export function LogTable({ rows, tz, today }: { rows: LogRow[]; tz: string; today: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const time = (iso: string | null) => (iso ? formatTimeParts(iso, lang, tz).time : null)
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('profileRecentCheckins')}</caption>
        <thead className="text-tx2 text-[13px]">
          <tr className="border-bd border-b">
            {[
              'profileColDay',
              'profileColIn',
              'profileColOut',
              'profileColPlace',
              'profileColMethod',
              'profileColStatus',
            ].map((k) => (
              <th key={k} scope="col" className="h-10 px-3 text-start font-medium whitespace-nowrap">
                {t(k)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const missingOut = !!r.first_in && !r.last_out && r.work_date < today
            const status = missingOut ? 'missing_out' : r.status
            const place = r.siteName
              ? `${pick(lang, r.siteName.name_ar, r.siteName.name_en)}${r.inEv?.distance_m != null ? ` · ${t('commonMetersShort', { n: Math.round(r.inEv.distance_m) })}` : ''}`
              : r.status === 'remote'
                ? t('profileHome')
                : '—'
            return (
              <tr key={r.work_date} className="border-bd border-b last:border-0">
                <td className="px-3 py-2.5 whitespace-nowrap">{formatDateShort(r.work_date, lang)}</td>
                <td className="num px-3 py-2.5">{time(r.first_in) ?? '—'}</td>
                <td className={cn('px-3 py-2.5', missingOut && 'text-late-tx')}>
                  {time(r.last_out) ? (
                    <span className="num">{time(r.last_out)}</span>
                  ) : r.first_in ? (
                    t('profileNoOut')
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-3 py-2.5">{place}</td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    {r.inEv?.method ? t(METHOD_KEY[r.inEv.method] ?? r.inEv.method) : '—'}
                    <ChannelBadge channel={r.inEv?.channel ?? null} />
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <StatusChip
                    status={status}
                    size="sm"
                    label={status === 'missing_out' ? t('statusMissingOut') : undefined}
                    tone={status === 'missing_out' ? 'late' : undefined}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function OverviewTab({ p }: { p: Profile }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const e = p.employee
  const rows: [string, ReactNode][] = [
    [t('employeesFieldEmail'), e.email ? <span dir="ltr">{e.email}</span> : '—'],
    [t('employeesFieldPhone'), e.phone ? <span dir="ltr">{e.phone}</span> : '—'],
    [t('employeesFieldStatus'), t(`employeesStatus${e.status[0]!.toUpperCase()}${e.status.slice(1)}`)],
    [
      t('profileDevice'),
      p.device ? [p.device.model, p.device.os_version].filter(Boolean).join(' · ') : t('employeesDeviceNone'),
    ],
  ]
  return (
    <div className="flex flex-wrap gap-5">
      <Card title={t('profileTabOverview')} className="flex-[2_1_420px]">
        <Stats p={p} />
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5">
              <dt className="text-tx2 text-xs">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card title={t('profileLeavesAndEval')} className="flex-[1_1_280px]">
        <BalanceGrid p={p} />
      </Card>
      {p.log.length > 0 && <p className="sr-only">{formatNumber(p.log.length, lang)}</p>}
    </div>
  )
}

function BalanceGrid({ p }: { p: Profile }) {
  const { lang } = usePreferences()
  const bal = new Map(p.balances.map((b) => [b.leave_type_id, b]))
  const shown = p.leaveTypes.filter((ty) => ty.tracks_balance && bal.has(ty.id)).slice(0, 4)
  if (shown.length === 0) return <EmptyState />
  return (
    <div className="grid grid-cols-2 gap-3">
      {shown.map((ty) => (
        <div key={ty.id} className="rounded-control bg-sunken/60 px-4 py-3 text-[13px]">
          <span className="text-tx2">{pick(lang, ty.name_ar, ty.name_en)}</span>
          <b className="num font-display block text-xl">{formatNumber(Number(bal.get(ty.id)!.available), lang)}</b>
        </div>
      ))}
    </div>
  )
}

function LeavesTab({ p }: { p: Profile }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const typeOf = new Map(p.leaveTypes.map((ty) => [ty.id, ty]))
  return (
    <div className="flex flex-wrap gap-5">
      <Card title={t('leavesTabBalances')} className="flex-[1_1_280px]">
        <BalanceGrid p={p} />
      </Card>
      <Card title={t('leavesTabRequests')} className="flex-[2_1_420px]">
        {p.requests.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="divide-bd flex flex-col divide-y">
            {p.requests.map((r) => {
              const ty = typeOf.get(r.leave_type_id)
              const st = REQ_STATUS[r.status]
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span className="flex flex-col gap-0.5">
                    <b className="font-semibold">
                      {ty ? pick(lang, ty.name_ar, ty.name_en) : '—'} ·{' '}
                      {r.half_day
                        ? t('webLeaveHalfDay')
                        : t('commonDaysCount', { n: formatNumber(Number(r.working_days), lang) })}
                    </b>
                    <span className="text-tx2 text-[13px]">
                      {r.start_date === r.end_date
                        ? formatDateShort(r.start_date, lang)
                        : `${formatDateShort(r.start_date, lang)} – ${formatDateShort(r.end_date, lang)}`}
                      {r.decision_note && <> · «{r.decision_note}»</>}
                    </span>
                  </span>
                  <StatusChip status={r.status} tone={st?.tone} label={st ? t(st.key) : undefined} size="sm" />
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
