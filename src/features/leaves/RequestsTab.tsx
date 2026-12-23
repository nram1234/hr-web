import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ColumnDef, RowSelectionState } from '@tanstack/react-table'
import { Card } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { StatusChip } from '@/components/StatusChip'
import { EmptyState, QueryState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useOrgFilters } from '@/features/org/useOrg'
import { pick, useMe } from '@/features/session/useMe'
import { isReadOnly } from '@/lib/auth'
import { useSession } from '@/features/auth/AuthProvider'
import { toAppError } from '@/lib/errors'
import { formatDateLong, formatDateShort, formatMonth, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import {
  balanceOf,
  conflictsFor,
  useBulkDecide,
  useHolidays,
  useLeaveMonth,
  useLeaveTypes,
  type QueueRequest,
  useLeaveQueue,
} from './api'
import { ApprovedLeaves } from './ApprovedLeaves'

type Queue = UseQueryResult<NonNullable<ReturnType<typeof useLeaveQueue>['data']>>

const PATH: Record<string, { tone: 'late' | 'holiday'; key: string }> = {
  pending_hr: { tone: 'late', key: 'webLeaveStageHr' },
  pending_manager: { tone: 'holiday', key: 'webLeaveStageManager' },
}

export function RequestsTab({ today, queue }: { today: string; queue: Queue }) {
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="flex min-w-0 flex-[2_1_620px] flex-col gap-5">
        <RequestsCard queue={queue} thisYear={Number(today.slice(0, 4))} />
        <ApprovedLeaves thisMonth={today.slice(0, 7)} />
      </div>
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
        <LeaveCalendar thisMonth={today.slice(0, 7)} />
        <UpcomingHolidays today={today} />
      </div>
    </div>
  )
}

function RequestsCard({ queue, thisYear }: { queue: Queue; thisYear: number }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const types = useLeaveTypes()
  const org = useOrgFilters()
  const bulk = useBulkDecide()
  const [selection, setSelection] = useState<RowSelectionState>({})
  const [open, setOpen] = useState<'approve' | 'reject' | null>(null)
  const typeName = useMemo(
    () => new Map((types.data ?? []).map((x) => [x.id, pick(lang, x.name_ar, x.name_en)])),
    [types.data, lang],
  )
  const deptName = useMemo(
    () => new Map((org.data?.departments ?? []).map((d) => [d.id, pick(lang, d.name_ar, d.name_en)])),
    [org.data, lang],
  )
  const q = queue.data
  // The server says which requests this person may decide (never their own); drop stale ids after a refetch.
  const canDecide = (r: QueueRequest) => q?.decidable.has(r.id) ?? false
  const selected = (q?.requests ?? []).filter((r) => selection[r.id] && canDecide(r))
  const atManager = selected.filter((r) => r.status === 'pending_manager').length
  // An executive only gets the checkboxes when a request needs them (HR's own leave, no other HR).
  const readOnly = isReadOnly(session) && !q?.decidable.size
  const n1 = (v: number) => formatNumber(v, lang, { maximumFractionDigits: 2 })
  const arrow = lang === 'ar' ? '←' : '→'
  const dates = (r: QueueRequest) =>
    r.start_date === r.end_date
      ? formatDateShort(r.start_date, lang)
      : `${formatDateShort(r.start_date, lang)} – ${formatDateShort(r.end_date, lang)}`

  const columns: ColumnDef<QueueRequest, unknown>[] = [
    ...(readOnly
      ? []
      : [
          {
            id: 'select',
            header: ({ table }) => (
              <input
                type="checkbox"
                aria-label={t('webSelectAll')}
                className="accent-brand size-4"
                checked={table.getIsAllRowsSelected()}
                ref={(el) => {
                  if (el) el.indeterminate = table.getIsSomeRowsSelected()
                }}
                onChange={table.getToggleAllRowsSelectedHandler()}
              />
            ),
            cell: ({ row }) => {
              const who = q?.people.get(row.original.employee_id)
              return (
                <input
                  type="checkbox"
                  aria-label={`${t('webSelect')} — ${pick(lang, who?.full_name_ar, who?.full_name_en)}`}
                  className="accent-brand size-4 disabled:opacity-30"
                  checked={row.getIsSelected()}
                  disabled={!row.getCanSelect()}
                  onChange={row.getToggleSelectedHandler()}
                  onClick={(e) => e.stopPropagation()}
                />
              )
            },
          } satisfies ColumnDef<QueueRequest, unknown>,
        ]),
    {
      id: 'employee',
      header: t('leavesColEmployee'),
      cell: ({ row }) => {
        const who = q?.people.get(row.original.employee_id)
        return (
          <span className="flex flex-col">
            <b className="font-semibold whitespace-nowrap">{pick(lang, who?.full_name_ar, who?.full_name_en) || '—'}</b>
            <span className="text-tx2 text-xs">{(who?.department_id && deptName.get(who.department_id)) || ''}</span>
          </span>
        )
      },
    },
    {
      id: 'type',
      header: t('leavesColTypeDuration'),
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="whitespace-nowrap">
            {t('leavesTypeDays', {
              type: typeName.get(row.original.leave_type_id) ?? '—',
              n: n1(row.original.working_days),
            })}
          </span>
          <span className="text-tx2 text-xs whitespace-nowrap">{dates(row.original)}</span>
        </span>
      ),
    },
    {
      id: 'balance',
      header: t('leavesColBalance'),
      cell: ({ row }) => {
        const b = q ? balanceOf(q.balances, row.original) : undefined
        if (!b || b.available == null) return '—'
        // A year that hasn't started has no accrued days yet: the server checked the expected balance on the start date (D24).
        if (b.available < 0 && b.year > thisYear)
          return <span className="text-tx2 text-xs">{t('leavesNextYearBalance')}</span>
        return (
          <span className="whitespace-nowrap">
            {n1(b.available + row.original.working_days)} {arrow} {n1(b.available)}
          </span>
        )
      },
    },
    {
      id: 'path',
      header: t('leavesColPath'),
      cell: ({ row }) => {
        const p = PATH[row.original.status]
        return p ? <StatusChip tone={p.tone} label={t(p.key)} size="sm" /> : <StatusChip status={row.original.status} />
      },
    },
    {
      id: 'notes',
      header: t('leavesColNotes'),
      cell: ({ row }) => {
        const r = row.original
        const who = q?.people.get(r.employee_id)
        const conflicts = q ? conflictsFor(r, who?.department_id, q.calendar) : []
        const text = conflicts.length
          ? conflicts
              .slice(0, 2)
              .map((c) => {
                const p = q?.people.get(c.employee_id)
                return t('leavesConflictWith', {
                  name: pick(lang, p?.full_name_ar, p?.full_name_en),
                  date: formatDateShort(c.start_date < r.start_date ? r.start_date : c.start_date, lang),
                })
              })
              .join(' · ')
          : [r.reason, r.attachment_path ? t('webLeaveAttachment') : null].filter(Boolean).join(' · ')
        return (
          <span className={cn('line-clamp-2 text-xs', conflicts.length ? 'text-late-tx font-medium' : 'text-tx2')}>
            {text}
          </span>
        )
      },
    },
  ]

  const run = async (approve: boolean, note: string) => {
    try {
      const r = await bulk.mutateAsync({ ids: selected.map((r) => r.id), approve, note })
      setSelection({})
      toast.success(
        t('leavesBulkDone', {
          done: formatNumber(r.decided.length, lang),
          skipped: formatNumber(r.skipped.length, lang),
        }),
      )
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }

  return (
    <Card className="p-0">
      {!readOnly && (
        <div className="border-bd flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
          <span className="text-sm" aria-live="polite">
            <b className="font-semibold">{t('leavesSelected', { n: formatNumber(selected.length, lang) })}</b>{' '}
            {atManager > 0 && (
              <span className="text-tx2">{t('leavesSelectedAtManager', { n: formatNumber(atManager, lang) })}</span>
            )}
          </span>
          <span className="flex gap-2">
            <Button variant="outline" size="sm" disabled={!selected.length} onClick={() => setOpen('reject')}>
              {t('commonReject')}
            </Button>
            <Button size="sm" disabled={!selected.length} onClick={() => setOpen('approve')}>
              {t('leavesApproveSelected')}
            </Button>
          </span>
        </div>
      )}
      <div className="px-5 pb-5">
        <QueryState query={queue}>
          {(data) =>
            data.requests.length === 0 ? (
              <EmptyState title={t('leavesNoRequests')} />
            ) : (
              <DataTable
                caption={t('leavesTabRequests')}
                columns={columns}
                data={data.requests}
                rowId={(r) => r.id}
                selection={readOnly ? undefined : selection}
                onSelectionChange={readOnly ? undefined : setSelection}
                canSelect={canDecide}
              />
            )
          }
        </QueryState>
      </div>
      <ConfirmDialog
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
        title={t(open === 'reject' ? 'leavesRejectSelected' : 'leavesApproveSelected')}
        body={
          <>
            <p>{t('leavesSelected', { n: formatNumber(selected.length, lang) })}</p>
            {atManager > 0 && <p>{t('leavesFinalOverManager', { n: formatNumber(atManager, lang) })}</p>}
          </>
        }
        confirmLabel={t(open === 'reject' ? 'commonReject' : 'commonApprove')}
        note={open === 'reject' ? 'required' : 'optional'}
        danger={open === 'reject'}
        onConfirm={(note) => run(open === 'approve', note)}
      />
    </Card>
  )
}

/** Month heatmap: people on approved leave per day (weekend muted). */
function LeaveCalendar({ thisMonth }: { thisMonth: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const weekend = useMe().data?.tenant?.weekendDays ?? [5, 6]
  const [month, setMonth] = useState(thisMonth)
  const q = useLeaveMonth(month)
  const wd = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'narrow', timeZone: 'UTC' })
  const heads = Array.from({ length: 7 }, (_, i) => wd.format(new Date(Date.UTC(2026, 11, 5 + i, 12)))) // Sat first
  return (
    <Card
      title={t('leavesCalendar', { month: formatMonth(month, lang) })}
      actions={<MonthSwitcher month={month} onChange={setMonth} />}
    >
      <span className="text-tx2 -mt-2 text-xs">{t('leavesCalendarLegend')}</span>
      <QueryState query={q}>
        {(counts) => {
          const first = new Date(`${month}-01T12:00:00Z`)
          const lead = (first.getUTCDay() - 6 + 7) % 7
          return (
            <div role="grid" aria-label={formatMonth(month, lang)} className="grid grid-cols-7 gap-1 text-center">
              {heads.map((h, i) => (
                <span key={i} role="columnheader" className="text-tx3 pb-1 text-xs">
                  {h}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`l${i}`} />
              ))}
              {[...counts].map(([date, k]) => {
                const day = Number(date.slice(8))
                const off = weekend.includes(new Date(`${date}T12:00:00Z`).getUTCDay())
                const lvl = off
                  ? ''
                  : k >= 15
                    ? 'bg-leave text-on-brand'
                    : k >= 8
                      ? 'bg-leave/45'
                      : k > 0
                        ? 'bg-leave-bg'
                        : 'bg-bg'
                return (
                  <span
                    key={date}
                    role="gridcell"
                    aria-label={`${formatDateLong(date, lang)}: ${off ? t('statusWeekend') : t('leavesOnLeaveCount', { n: formatNumber(k, lang) })}`}
                    className={cn(
                      'rounded-field flex aspect-square flex-col items-center justify-center text-xs',
                      off ? 'text-tx3' : lvl,
                    )}
                  >
                    <span className="num">{day}</span>
                    {!off && k > 0 && <b className="num text-[13px] font-semibold">{k}</b>}
                  </span>
                )
              })}
            </div>
          )
        }}
      </QueryState>
    </Card>
  )
}

function UpcomingHolidays({ today }: { today: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useHolidays()
  return (
    <Card title={t('leavesUpcomingHolidays')}>
      <QueryState query={q}>
        {(rows) => {
          const next = rows.filter((h) => h.date >= today).slice(0, 4)
          return next.length === 0 ? (
            <p className="text-tx2 text-sm">{t('commonEmpty')}</p>
          ) : (
            <ul className="divide-bd flex flex-col divide-y">
              {next.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>{pick(lang, h.name_ar, h.name_en)}</span>
                  <span className="text-tx2">{formatDateLong(h.date, lang)}</span>
                </li>
              ))}
            </ul>
          )
        }}
      </QueryState>
      <span className="text-tx3 text-xs">{t('leavesHolidaysNote')}</span>
    </Card>
  )
}
