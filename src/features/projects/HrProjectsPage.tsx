import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import { KpiTile } from '@/components/KpiTile'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { Card, PageHeader } from '@/components/PageHeader'
import { StatusChip } from '@/components/StatusChip'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { pick, useTenantTimezone } from '@/features/session/useMe'
import { isHr, isExecutive } from '@/lib/auth'
import { formatDateShort, formatMonth, formatNumber, localDateKey } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { useProjectSummary, useTimesheetQueue, useUtilization, type ProjectRow } from './api'
import { asHealth, budgetPct, daysUntil, groupQueue, HEALTH, overallUtilization } from './logic'
import { ProjectDialog } from './ProjectDialog'
import { TimesheetReviewCard } from './TimesheetReview'

const BAR: Record<string, string> = { ok: 'bg-brand', risk: 'bg-late', over: 'bg-absent' }

/** المشاريع والتايم شيت — HRProjects.dc.html. URL: ?month=YYYY-MM */
export default function HrProjectsPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const tz = useTenantTimezone()
  const today = localDateKey(new Date(), tz)
  const thisMonth = today.slice(0, 7)
  const [params, setParams] = useSearchParams()
  const raw = params.get('month')
  const month = raw && /^\d{4}-\d{2}$/.test(raw) && raw <= thisMonth ? raw : thisMonth
  const canEdit = isHr(session) || session.roles.includes('project_manager')
  const seesAll = isHr(session) || isExecutive(session)
  const summary = useProjectSummary(month)
  const util = useUtilization(month, seesAll)
  const queue = useTimesheetQueue()
  const [editing, setEditing] = useState<ProjectRow | null | 'new'>(null)

  const projects = summary.data ?? []
  const open = projects.filter((p) => p.status === 'active' || p.status === 'planned' || p.status === 'on_hold')
  const atRisk = open.filter((p) => p.health !== 'ok').length
  const attHours = (util.data ?? []).reduce((s, r) => s + r.attendance_hours, 0)
  const prjHours = projects.reduce((s, p) => s + p.month_hours, 0)
  const pendingWeeks = queue.data ? groupQueue(queue.data) : []
  const lateWeeks = pendingWeeks.filter((g) => daysUntil(g.week, today) < -7).length

  return (
    <>
      <PageHeader
        title={t('prjTitle')}
        subtitle={t('prjSubtitle', { month: formatMonth(month, lang) })}
        actions={
          <>
            <MonthSwitcher
              month={month}
              max={thisMonth}
              onChange={(m) => setParams(m === thisMonth ? {} : { month: m }, { replace: true })}
            />
            {canEdit && (
              <Button onClick={() => setEditing('new')}>
                <Plus aria-hidden />
                {t('prjNew')}
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label={t('prjKpiActive')}
          value={summary.data ? formatNumber(open.length, lang) : '—'}
          sub={t('prjKpiAtRisk', { n: formatNumber(atRisk, lang) })}
          tone={atRisk ? 'late' : 'ok'}
        />
        {seesAll && (
          <KpiTile
            label={t('prjKpiUtilization')}
            value={util.data ? `${formatNumber(overallUtilization(util.data), lang)}%` : '—'}
            sub={t('prjKpiUtilizationTarget')}
          />
        )}
        <KpiTile
          label={t('prjKpiMonthHours')}
          value={summary.data ? formatNumber(Math.round(prjHours), lang) : '—'}
          sub={
            seesAll && util.data ? t('prjKpiOfAttendance', { n: formatNumber(Math.round(attHours), lang) }) : undefined
          }
        />
        <KpiTile
          label={t('prjKpiPending')}
          value={queue.data ? formatNumber(pendingWeeks.length, lang) : '—'}
          sub={t('prjKpiPendingLate', { n: formatNumber(lateWeeks, lang) })}
          tone={lateWeeks ? 'late' : undefined}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <Card title={t('prjTableTitle')}>
          {summary.isPending ? (
            <LoadingBlock />
          ) : summary.error ? (
            <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
          ) : projects.length === 0 ? (
            <EmptyState title={t('prjEmpty')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-tx2 text-xs">
                  <tr className="border-bd border-b">
                    <th className="py-2.5 text-start font-medium">{t('prjColProject')}</th>
                    <th className="py-2.5 text-start font-medium">{t('prjColTeam')}</th>
                    <th className="py-2.5 text-start font-medium">{t('prjColBudget')}</th>
                    <th className="py-2.5 text-start font-medium">{t('prjColDue')}</th>
                    <th className="py-2.5 text-start font-medium">{t('prjColStatus')}</th>
                  </tr>
                </thead>
                <tbody className="divide-bd divide-y">
                  {projects.map((p) => (
                    <ProjectRowView key={p.id} p={p} today={today} onOpen={() => setEditing(p)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-5">
          {seesAll && (
            <Card title={t('prjUtilTitle')}>
              {util.isPending ? (
                <LoadingBlock rows={4} />
              ) : util.error ? (
                <ErrorState error={util.error} onRetry={() => void util.refetch()} />
              ) : (util.data ?? []).length === 0 ? (
                <EmptyState title={t('prjUtilEmpty')} />
              ) : (
                <ul className="flex flex-col gap-3">
                  {util.data!.map((u) => (
                    <li key={u.department_id} className="flex flex-col gap-1">
                      <div className="flex justify-between text-sm">
                        <span>{pick(lang, u.name_ar, u.name_en)}</span>
                        <b className="num">{formatNumber(u.utilization_pct, lang)}%</b>
                      </div>
                      <div
                        className="bg-sunken rounded-pill h-2 overflow-hidden"
                        role="meter"
                        aria-label={pick(lang, u.name_ar, u.name_en)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={u.utilization_pct}
                      >
                        <div className="bg-brand h-full" style={{ width: `${u.utilization_pct}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <TimesheetReviewCard
            readOnly={
              !isHr(session) && !session.roles.includes('project_manager') && !session.roles.includes('team_lead')
            }
          />
        </div>
      </div>

      {editing && (
        <ProjectDialog
          project={editing === 'new' ? null : editing}
          today={today}
          canEdit={
            isHr(session) ||
            (editing === 'new' ? canEdit : editing.manager_id === session.employeeId && !!session.employeeId)
          }
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function ProjectRowView({ p, today, onOpen }: { p: ProjectRow; today: string; onOpen: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const health = asHealth(p.health)
  const pct = budgetPct(p.logged_hours, p.hours_budget)
  const closed = p.status === 'completed' || p.status === 'cancelled'
  const days = p.end_date ? daysUntil(p.end_date, today) : null
  const due = closed
    ? t(`prjStatus_${p.status}`)
    : p.end_date === null
      ? t('prjOngoing')
      : days !== null && days < 0
        ? t('prjOverdueDays', { n: formatNumber(-days, lang), count: -days })
        : formatDateShort(p.end_date, lang)
  return (
    <tr className="hover:bg-sunken/60 cursor-pointer" onClick={onOpen}>
      <td className="py-3">
        <button type="button" className="flex flex-col text-start">
          <b className="font-semibold">{p.name}</b>
          <span className="text-tx2 text-xs">{p.client_name ?? '—'}</span>
        </button>
      </td>
      <td className="text-tx2 py-3">{t('prjMembersN', { count: p.members, n: formatNumber(p.members, lang) })}</td>
      <td className="py-3">
        <div className="flex min-w-40 flex-col gap-1">
          <span className="num text-xs">
            {p.hours_budget
              ? t('prjHoursOf', {
                  used: formatNumber(Math.round(p.logged_hours), lang),
                  budget: formatNumber(p.hours_budget, lang),
                })
              : t('prjHoursNoBudget', { used: formatNumber(Math.round(p.logged_hours), lang) })}
          </span>
          {pct !== null && (
            <div className="bg-sunken rounded-pill h-1.5 overflow-hidden" aria-hidden>
              <div className={cn('h-full', BAR[health])} style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      </td>
      <td className={cn('py-3', days !== null && days < 0 && !closed ? 'text-absent-tx' : 'text-tx2')}>{due}</td>
      <td className="py-3">
        {closed ? (
          <StatusChip tone="holiday" label={t(`prjStatus_${p.status}`)} size="sm" />
        ) : (
          <StatusChip tone={HEALTH[health].tone} label={t(HEALTH[health].key)} size="sm" />
        )}
      </td>
    </tr>
  )
}
