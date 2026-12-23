import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker } from 'react-router'
import { ChevronLeft, ChevronRight, Send } from 'lucide-react'
import { Card, PageHeader } from '@/components/PageHeader'
import { StatusChip, type Tone } from '@/components/StatusChip'
import { EmptyState, QueryState } from '@/components/States'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { useMe } from '@/features/session/useMe'
import { TimesheetReviewCard } from '@/features/projects/TimesheetReview'
import { addDays, hours, weekStart } from '@/features/projects/logic'
import { formatDateShort, formatNumber, intlLocale, localDateKey } from '@/lib/format'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { useMyWeek, useSaveWeek, useSubmitWeek, type CellChange, type MyEntry, type MyProject } from './api'
import { canLog, cellKey, cellState, parseHours, weekStatus } from './logic'

const STATUS_TONE: Record<string, Tone> = {
  draft: 'holiday',
  submitted: 'late',
  approved: 'ok',
  rejected: 'absent',
  empty: 'holiday',
  mixed: 'brand',
}

const DAY = 24 * 60

export default function MyTimesheetPage() {
  const { t } = useTranslation()
  const s = useSession()
  const tz = useMe().data?.tenant?.timezone ?? 'Africa/Cairo'
  const today = localDateKey(new Date(), tz)
  const [week, setWeek] = useState(() => weekStart(today))
  const reviewer = s.roles.includes('team_lead') || s.roles.includes('project_manager')
  const q = useMyWeek(week)
  const [dirty, setDirty] = useState(false)
  const leave = useLeaveGuard(dirty)

  return (
    <>
      <PageHeader title={t('meTsTitle')} subtitle={t('meTsSubtitle')} />
      <WeekNav week={week} today={weekStart(today)} onChange={(w) => leave.ask(() => setWeek(w))} />
      <QueryState query={q}>
        {(data) => (
          <WeekGrid key={week + JSON.stringify(data.entries)} week={week} today={today} onDirty={setDirty} {...data} />
        )}
      </QueryState>
      {leave.dialog}
      {reviewer && <TimesheetReviewCard />}
    </>
  )
}

/** Unsaved hours: asks before changing week or page, and lets the browser ask before closing the tab. */
function useLeaveGuard(dirty: boolean) {
  const { t } = useTranslation()
  const [next, setNext] = useState<(() => void) | null>(null)
  const confirmed = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  )
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const blocked = blocker.state === 'blocked'
  return {
    ask: (go: () => void) => (dirty ? setNext(() => go) : go()),
    dialog: (
      <ConfirmDialog
        open={blocked || next !== null}
        onOpenChange={(open) => {
          if (open) return
          if (blocked && !confirmed.current) blocker.reset()
          confirmed.current = false
          setNext(null)
        }}
        title={t('meTsUnsavedTitle')}
        body={t('meTsUnsavedBody')}
        confirmLabel={t('meTsUnsavedLeave')}
        danger
        onConfirm={() => {
          confirmed.current = true
          if (blocked) blocker.proceed()
          else next?.()
        }}
      />
    ),
  }
}

function WeekNav({ week, today, onChange }: { week: string; today: string; onChange: (w: string) => void }) {
  const isCurrent = week === today
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="icon" aria-label={t('meTsPrevWeek')} onClick={() => onChange(addDays(week, -7))}>
        <Prev className="size-4" aria-hidden />
      </Button>
      <span className="num min-w-48 text-center font-semibold" aria-live="polite">
        {formatDateShort(week, lang)} – {formatDateShort(addDays(week, 6), lang)}
      </span>
      <Button variant="outline" size="icon" aria-label={t('meTsNextWeek')} disabled={week >= today} onClick={() => onChange(addDays(week, 7))}>
        <Next className="size-4" aria-hidden />
      </Button>
      {!isCurrent && (
        <Button variant="link" onClick={() => onChange(today)}>
          {t('meTsThisWeek')}
        </Button>
      )}
    </div>
  )
}

function WeekGrid({
  week,
  today,
  projects,
  entries,
  onDirty,
}: {
  week: string
  today: string
  onDirty: (dirty: boolean) => void
  projects: MyProject[]
  entries: MyEntry[]
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const days = useMemo(() => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(week, i)), [week])
  const byCell = useMemo(() => {
    const m = new Map<string, MyEntry[]>()
    for (const e of entries) {
      const k = cellKey(e.project_id, e.work_date)
      m.set(k, [...(m.get(k) ?? []), e])
    }
    return m
  }, [entries])
  const initial = () => {
    const v: Record<string, string> = {}
    for (const [k, es] of byCell) {
      const total = es.reduce((s, e) => s + e.minutes, 0)
      if (total) v[k] = String(hours(total))
    }
    return v
  }
  const [init] = useState<Record<string, string>>(initial)
  const [values, setValues] = useState<Record<string, string>>(init)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const save = useSaveWeek(week)
  const submit = useSubmitWeek(week)
  const status = weekStatus(entries)
  const rejected = entries.filter((e) => e.status === 'rejected' && e.review_note)
  const dayName = (d: string) =>
    new Intl.DateTimeFormat(intlLocale(lang), { weekday: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'))

  const changes = (): CellChange[] | null => {
    const out: CellChange[] = []
    for (const p of projects)
      for (const d of days) {
        const k = cellKey(p.id, d)
        const es = byCell.get(k) ?? []
        if (cellState(es) !== 'editable') continue
        if ((values[k] ?? '') === (init[k] ?? '')) continue
        const mins = parseHours(values[k] ?? '')
        if (mins === null) return null
        if (mins !== (es[0]?.minutes ?? 0))
          out.push({ project_id: p.id, work_date: d, minutes: mins, existing: es[0] ?? null })
      }
    return out
  }
  const pending = changes()
  const dirty = pending === null || pending.length > 0
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])
  const dayTotal = (d: string) => projects.reduce((s, p) => s + (parseHours(values[cellKey(p.id, d)] ?? '') ?? 0), 0)
  const weekTotal = days.reduce((s, d) => s + dayTotal(d), 0)

  const doSave = async () => {
    const c = changes()
    if (c === null) return (setError(t('meTsErrHours')), false)
    const full = days.find((d) => dayTotal(d) > DAY && c.some((x) => x.work_date === d))
    if (full) return (setError(t('meTsErrDay', { day: `${dayName(full)} ${formatDateShort(full, lang)}` })), false)
    setError(null)
    try {
      if (c.length) await save.mutateAsync(c)
      return true
    } catch (e) {
      setError(t(toAppError(e).key))
      return false
    }
  }
  const doSubmit = async () => {
    if (!(await doSave())) return
    try {
      const n = await submit.mutateAsync()
      toast.success(t('meTsSubmitted', { count: n }))
    } catch (e) {
      setError(t(toAppError(e).key))
    }
    setConfirm(false)
  }
  const submittable =
    entries.some((e) => ['draft', 'rejected'].includes(e.status) && e.minutes > 0) ||
    (pending?.some((c) => c.minutes > 0) ?? false)

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {t('meTsWeek')}
          <StatusChip tone={STATUS_TONE[status] ?? 'brand'} label={t(`meTsStatus_${status}`)} />
        </span>
      }
      actions={
        projects.length > 0 && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!dirty || save.isPending}
              onClick={() => void doSave().then((ok) => ok && toast.success(t('commonSaved')))}
            >
              {t('meTsSaveDraft')}
            </Button>
            <Button disabled={!submittable || save.isPending || submit.isPending} onClick={() => setConfirm(true)}>
              <Send className="size-4" aria-hidden /> {t('meTsSubmit')}
            </Button>
          </div>
        )
      }
    >
      {rejected.length > 0 && (
        <div role="status" className="rounded-card bg-absent-bg text-absent-tx flex flex-col gap-1 p-3 text-sm">
          <b>{t('meTsRejectedTitle')}</b>
          {[...new Set(rejected.map((e) => e.review_note))].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      )}
      {projects.length === 0 ? (
        <EmptyState title={t('meTsNoProjects')} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm" aria-label={t('meTsWeek')}>
            <thead className="text-tx2 text-xs">
              <tr className="border-bd border-b">
                <th className="py-2.5 text-start font-medium">{t('meTsProject')}</th>
                {days.map((d) => (
                  <th key={d} className={cn('py-2.5 text-center font-medium', d === today && 'text-brand')}>
                    <div>{dayName(d)}</div>
                    <div className="num text-tx3">{formatDateShort(d, lang)}</div>
                  </th>
                ))}
                <th className="py-2.5 text-center font-medium">{t('meTsTotal')}</th>
              </tr>
            </thead>
            <tbody className="divide-bd divide-y">
              {projects.map((p) => {
                const rowTotal = days.reduce((s, d) => s + (parseHours(values[cellKey(p.id, d)] ?? '') ?? 0), 0)
                return (
                  <tr key={p.id}>
                    <th scope="row" className="py-2 text-start font-normal">
                      <b className="block font-semibold">{p.name}</b>
                      {p.client_name && <span className="text-tx3 text-xs">{p.client_name}</span>}
                    </th>
                    {days.map((d) => {
                      const k = cellKey(p.id, d)
                      const es = byCell.get(k) ?? []
                      const st = cellState(es)
                      const label = t('meTsCell', { project: p.name, day: `${dayName(d)} ${formatDateShort(d, lang)}` })
                      return (
                        <td key={d} className="px-1 py-2 text-center">
                          {es.length === 0 && !canLog(p, d, today) ? (
                            <span aria-label={label} title={t('meTsClosedDay')} className="text-tx3">
                              –
                            </span>
                          ) : st === 'editable' ? (
                            <input
                              aria-label={label}
                              inputMode="decimal"
                              className={cn(
                                'num border-bd bg-surface focus-visible:ring-brand h-9 w-16 rounded-md border text-center outline-none focus-visible:ring-2',
                                es[0]?.status === 'rejected' && 'border-absent-tx',
                                parseHours(values[k] ?? '') === null && 'border-absent-tx bg-absent-bg',
                              )}
                              value={values[k] ?? ''}
                              placeholder="–"
                              onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
                            />
                          ) : (
                            <span
                              aria-label={label}
                              title={t(`meTsStatus_${es[0]!.status}`)}
                              className={cn(
                                'num inline-flex h-9 w-16 items-center justify-center rounded-md',
                                es.every((e) => e.status === 'approved')
                                  ? 'bg-ok-bg text-ok-tx'
                                  : 'bg-late-bg text-late-tx',
                              )}
                            >
                              {formatNumber(hours(es.reduce((s, e) => s + e.minutes, 0)), lang)}
                            </span>
                          )}
                        </td>
                      )
                    })}
                    <td className="num py-2 text-center font-semibold">{formatNumber(hours(rowTotal), lang)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="border-bd border-t-2">
                <th scope="row" className="py-2.5 text-start font-semibold">
                  {t('meTsTotal')}
                </th>
                {days.map((d) => (
                  <td key={d} className={cn('num py-2.5 text-center', dayTotal(d) > DAY && 'text-absent-tx font-semibold')}>
                    {formatNumber(hours(dayTotal(d)), lang)}
                  </td>
                ))}
                <td className="num font-display py-2.5 text-center text-base font-semibold">
                  {formatNumber(hours(weekTotal), lang)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="text-tx3 text-xs">{t('meTsHint')}</p>
      {error && (
        <p role="alert" className="text-absent-tx text-sm">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('meTsSubmit')}
        body={t('meTsSubmitConfirm', { h: formatNumber(hours(weekTotal), lang) })}
        confirmLabel={t('meTsSubmit')}
        onConfirm={doSubmit}
      />
    </Card>
  )
}
