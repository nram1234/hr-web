import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type ColumnDef } from '@tanstack/react-table'
import { Card } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { ChannelBadge, StatusChip } from '@/components/StatusChip'
import { EmptyState, QueryState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { pick } from '@/features/session/useMe'
import { isHr } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { formatDateLong, formatNumber, formatTime } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import {
  useDecide,
  useExceptions,
  useMonthlyLog,
  useRegularizations,
  type MonthRow,
  type Person,
  type SiteRow,
} from './api'

function useHm() {
  const { t } = useTranslation()
  return (min: number) => {
    const m = Math.max(0, Math.round(min))
    return `${t('commonHoursShort', { n: Math.floor(m / 60) })} ${t('commonMinutesShort', { n: m % 60 })}`
  }
}

export function MonthlyTab({ thisMonth }: { thisMonth: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const hm = useHm()
  const [month, setMonth] = useState(thisMonth)
  const q = useMonthlyLog(month)
  const n = (v: number) => formatNumber(v, lang)
  const name = (id: string) => {
    const p = q.data?.people.get(id)
    return pick(lang, p?.full_name_ar, p?.full_name_en) || '—'
  }
  const rows = [...(q.data?.rows ?? [])].sort((a, b) => name(a.employee_id).localeCompare(name(b.employee_id), lang))
  const columns: ColumnDef<MonthRow, unknown>[] = [
    {
      id: 'name',
      header: t('reportsColEmployee'),
      cell: ({ row }) => <b className="font-semibold">{name(row.original.employee_id)}</b>,
    },
    {
      id: 'present',
      header: t('reportsColPresentDays'),
      cell: ({ row }) => <span className="num">{n(row.original.present)}</span>,
    },
    {
      id: 'lateDays',
      header: t('reportsColLateDays'),
      cell: ({ row }) => <span className="num">{n(row.original.lateDays)}</span>,
    },
    {
      id: 'lateMinutes',
      header: t('reportsColLateMinutes'),
      cell: ({ row }) => <span className="num">{n(row.original.lateMinutes)}</span>,
    },
    {
      id: 'absent',
      header: t('reportsColAbsentDays'),
      cell: ({ row }) => <span className="num">{n(row.original.absent)}</span>,
    },
    {
      id: 'leave',
      header: t('reportsColLeaveDays'),
      cell: ({ row }) => <span className="num">{n(row.original.leave)}</span>,
    },
    {
      id: 'worked',
      header: t('attendanceColWorked'),
      cell: ({ row }) => <span className="whitespace-nowrap">{hm(row.original.worked)}</span>,
    },
    {
      id: 'overtime',
      header: t('attendanceColOvertime'),
      cell: ({ row }) => <span className="whitespace-nowrap">{hm(row.original.overtime)}</span>,
    },
  ]
  return (
    <Card
      title={t('attendanceTabMonthly')}
      actions={<MonthSwitcher month={month} onChange={setMonth} max={thisMonth} />}
    >
      <DataTable
        caption={t('attendanceTabMonthly')}
        columns={columns}
        data={rows}
        rowId={(r) => r.employee_id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
      />
    </Card>
  )
}

type Decision = { id: string; approve: boolean; summary: string } | null

/** Shared approve / reject with a note (required to reject). */
function DecisionDialog({
  kind,
  decision,
  onClose,
}: {
  kind: 'regularization' | 'exception'
  decision: Decision
  onClose: () => void
}) {
  const { t } = useTranslation()
  const decide = useDecide(kind)
  return (
    <ConfirmDialog
      open={decision !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t(decision?.approve ? 'commonApprove' : 'commonReject')}
      confirmLabel={t(decision?.approve ? 'commonApprove' : 'commonReject')}
      body={decision?.summary}
      note={decision?.approve ? 'optional' : 'required'}
      danger={decision?.approve === false}
      onConfirm={async (note) => {
        try {
          await decide.mutateAsync({ id: decision!.id, approve: decision!.approve, note })
          toast.success(t(decision!.approve ? 'attendanceApproved' : 'attendanceRejectedDone'))
        } catch (e) {
          toast.error(t(toAppError(e).key))
        }
      }}
    />
  )
}

function DecideButtons({ onDecide, who }: { onDecide: (approve: boolean) => void; who: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 gap-2">
      <Button size="sm" onClick={() => onDecide(true)} aria-label={`${t('commonApprove')} — ${who}`}>
        {t('commonApprove')}
      </Button>
      <Button size="sm" variant="outline" onClick={() => onDecide(false)} aria-label={`${t('commonReject')} — ${who}`}>
        {t('commonReject')}
      </Button>
    </div>
  )
}

/** Mirrors the server: HR decides for everyone, anyone else only for their direct reports (executives are read-only). */
function useCanDecide() {
  const s = useSession()
  return (people: Map<string, Person>, id: string) =>
    isHr(s) || (!!s.employeeId && people.get(id)?.manager_id === s.employeeId)
}

const personName = (people: Map<string, Person>, id: string, lang: string) => {
  const p = people.get(id)
  return pick(lang, p?.full_name_ar, p?.full_name_en) || '—'
}

export function RegularizationsTab({ timeZone }: { timeZone: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useRegularizations()
  const canDecide = useCanDecide()
  const [decision, setDecision] = useState<Decision>(null)
  const time = (v: string | null) => (v ? formatTime(v, lang, timeZone) : '—')
  return (
    <Card title={t('attendanceTabRegularizations')}>
      <QueryState query={q}>
        {({ rows, people }) =>
          rows.length === 0 ? (
            <EmptyState title={t('attendanceNoRegularizations')} />
          ) : (
            <ul className="divide-bd flex flex-col divide-y">
              {rows.map((r) => {
                const who = personName(people, r.employee_id, lang)
                const summary = `${who} · ${formatDateLong(r.work_date, lang)} · ${t('profileColIn')} ${time(r.requested_in)} · ${t('profileColOut')} ${time(r.requested_out)}`
                return (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <b className="font-semibold">{who}</b>
                        <span className="text-tx2 text-sm">{formatDateLong(r.work_date, lang)}</span>
                        <StatusChip status={r.status} size="sm" />
                      </span>
                      <span className="text-tx2 text-sm">
                        {t('attendanceRegRequested')}: {t('profileColIn')}{' '}
                        <span className="num">{time(r.requested_in)}</span> · {t('profileColOut')}{' '}
                        <span className="num">{time(r.requested_out)}</span>
                      </span>
                      <span className="text-sm">
                        {t('commonReason')}: {r.reason}
                      </span>
                    </div>
                    {canDecide(people, r.employee_id) && (
                      <DecideButtons who={who} onDecide={(approve) => setDecision({ id: r.id, approve, summary })} />
                    )}
                  </li>
                )
              })}
            </ul>
          )
        }
      </QueryState>
      <DecisionDialog kind="regularization" decision={decision} onClose={() => setDecision(null)} />
    </Card>
  )
}

export function ExceptionsTab({ timeZone, sites }: { timeZone: string; sites: SiteRow[] }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useExceptions()
  const canDecide = useCanDecide()
  const [decision, setDecision] = useState<Decision>(null)
  const siteName = useMemo(() => new Map(sites.map((s) => [s.id, pick(lang, s.name_ar, s.name_en)])), [sites, lang])
  return (
    <Card title={t('attendanceTabExceptions')}>
      <QueryState query={q}>
        {({ rows, people }) =>
          rows.length === 0 ? (
            <EmptyState title={t('attendanceNoExceptions')} />
          ) : (
            <ul className="divide-bd flex flex-col divide-y">
              {rows.map((e) => {
                const who = personName(people, e.employee_id, lang)
                const where = t('attendanceFromSite', {
                  m: formatNumber(Math.round(e.distance_m ?? 0), lang),
                  site: (e.site_id && siteName.get(e.site_id)) || '—',
                })
                const summary = `${who} · ${formatTime(e.server_time, lang, timeZone)} · ${where}`
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <b className="font-semibold">{who}</b>
                        <span className="num text-tx2 text-sm">
                          {formatDateLong(e.server_time, lang, timeZone)} · {formatTime(e.server_time, lang, timeZone)}
                        </span>
                        <StatusChip tone="absent" label={t('statusOutOfZone')} size="sm" />
                        <ChannelBadge channel={e.channel} />
                      </span>
                      <span className="text-tx2 text-sm">{where}</span>
                      {e.exception_reason && (
                        <span className="text-sm">
                          {t('commonReason')}: {e.exception_reason}
                        </span>
                      )}
                    </div>
                    {canDecide(people, e.employee_id) && (
                      <DecideButtons who={who} onDecide={(approve) => setDecision({ id: e.id, approve, summary })} />
                    )}
                  </li>
                )
              })}
            </ul>
          )
        }
      </QueryState>
      <DecisionDialog kind="exception" decision={decision} onClose={() => setDecision(null)} />
    </Card>
  )
}
