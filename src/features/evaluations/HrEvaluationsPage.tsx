import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Check, Plus } from 'lucide-react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Card, PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/AuthProvider'
import { isHr } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { formatDateShort, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { useCriteria, useCycleActions, useCycleProgress, useCycles, type Cycle, type Progress } from './api'
import { asWeights, barHeights, cycleTitle, GROUPS, nextAction, pct, stepStates } from './logic'
import { FormulaDialog } from './FormulaDialog'
import { OpenCycleDialog } from './OpenCycleDialog'
import { ManagersCard, PeopleCard } from './Panels'

/** التقييمات — HREvaluations.dc.html. URL: ?cycle=<id> */
export default function HrEvaluationsPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const hr = isHr(session)
  const cycles = useCycles()
  const [params, setParams] = useSearchParams()
  const list = cycles.data ?? []
  const selected =
    list.find((c) => c.id === params.get('cycle')) ?? list.find((c) => c.stage !== 'closed') ?? list[0] ?? null
  const progress = useCycleProgress(selected?.id ?? null)
  const [opening, setOpening] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const actions = useCycleActions()
  const action = selected ? nextAction(selected.stage) : null

  const runAction = async () => {
    if (!selected || !action) return
    try {
      if (action === 'publish') {
        const n = await actions.publish.mutateAsync(selected.id)
        toast.success(t('evPublished', { n }))
      } else {
        await actions.advance.mutateAsync(selected.id)
        toast.success(t('commonSaved'))
      }
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }

  const deadline =
    selected &&
    (selected.stage === 'calibration'
      ? selected.deadlines.calibration
      : (selected.deadlines.manager ?? selected.deadlines.self))

  return (
    <>
      <PageHeader
        title={t('evTitle')}
        subtitle={
          selected
            ? deadline && selected.stage !== 'published' && selected.stage !== 'closed'
              ? t('evCycleSubtitle', { name: cycleTitle(selected, t, lang), date: formatDateShort(deadline, lang) })
              : cycleTitle(selected, t, lang)
            : undefined
        }
        actions={
          <>
            {list.length > 1 && (
              <Select
                aria-label={t('evCycleLabel')}
                value={selected?.id ?? ''}
                onChange={(e) => setParams({ cycle: e.target.value }, { replace: true })}
              >
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {cycleTitle(c, t, lang)}
                  </option>
                ))}
              </Select>
            )}
            {hr && (
              <Button variant="outline" onClick={() => setOpening(true)}>
                <Plus aria-hidden />
                {t('evOpenCycle')}
              </Button>
            )}
            {hr && action && (
              <Button
                onClick={() => setConfirm(true)}
                disabled={actions.advance.isPending || actions.publish.isPending}
              >
                {t(
                  action === 'publish'
                    ? 'evActionPublish'
                    : action === 'close'
                      ? 'evActionClose'
                      : `evActionAdvance_${action === 'advance_manager' ? 'manager' : 'calibration'}`,
                )}
              </Button>
            )}
          </>
        }
      />

      {cycles.isPending ? (
        <LoadingBlock />
      ) : cycles.error ? (
        <ErrorState error={cycles.error} onRetry={() => void cycles.refetch()} />
      ) : !selected ? (
        <Card>
          <EmptyState
            title={t('evNoCycles')}
            body={t('evNoCyclesBody')}
            action={
              hr && (
                <Button className="mt-2" onClick={() => setOpening(true)}>
                  {t('evOpenCycle')}
                </Button>
              )
            }
          />
        </Card>
      ) : progress.isPending ? (
        <LoadingBlock rows={6} />
      ) : progress.error || !progress.data ? (
        <ErrorState error={progress.error} onRetry={() => void progress.refetch()} />
      ) : (
        <>
          <Stepper p={progress.data} />
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Distribution p={progress.data} />
            <Formula cycle={selected} canEdit={session.roles.includes('company_admin')} />
          </div>
          <ManagersCard p={progress.data} canRemind={hr} />
          <PeopleCard cycle={selected} canCalibrate={hr && selected.stage === 'calibration'} />
        </>
      )}

      {opening && <OpenCycleDialog onClose={() => setOpening(false)} onOpened={(id) => setParams({ cycle: id })} />}
      {action && (
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title={t(
            action === 'publish'
              ? 'evActionPublish'
              : action === 'close'
                ? 'evActionClose'
                : `evActionAdvance_${action === 'advance_manager' ? 'manager' : 'calibration'}`,
          )}
          body={t(
            action === 'publish'
              ? 'evConfirmPublish'
              : action === 'close'
                ? 'evConfirmClose'
                : `evConfirmAdvance_${action === 'advance_manager' ? 'manager' : 'calibration'}`,
          )}
          onConfirm={runAction}
        />
      )}
    </>
  )
}

function Stepper({ p }: { p: Progress }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const c = p.cycle
  const states = stepStates(c.stage)
  const f = (n: number) => formatNumber(n, lang)
  const sub = [
    formatDateShort(c.opened_at, lang),
    t('evStepCount', { done: f(p.self.done), total: f(p.self.total), pct: f(pct(p.self.done, p.self.total)) }),
    states[2] === 'current'
      ? t('evStepCountRunning', { done: f(p.manager.done), total: f(p.manager.total) })
      : t('evStepCount', {
          done: f(p.manager.done),
          total: f(p.manager.total),
          pct: f(pct(p.manager.done, p.manager.total)),
        }),
    c.deadlines.manager && states[3] === 'todo'
      ? t('evStepStarts', { date: formatDateShort(c.deadlines.manager, lang) })
      : c.deadlines.calibration
        ? formatDateShort(c.deadlines.calibration, lang)
        : '',
    c.published_at
      ? t('evStepPublished', { date: formatDateShort(c.published_at, lang) })
      : c.deadlines.calibration
        ? formatDateShort(c.deadlines.calibration, lang)
        : '',
  ]
  const progressOf = [100, pct(p.self.done, p.self.total), pct(p.manager.done, p.manager.total), 0, 0]
  return (
    <section className="rounded-card-lg border-bd bg-surface border p-5" aria-label={t('evCycleLabel')}>
      <ol className="grid gap-4 sm:grid-cols-5">
        {states.map((s, i) => (
          <li key={i} aria-current={s === 'current' ? 'step' : undefined} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'num grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold',
                  s === 'done' && 'bg-ok text-on-brand',
                  s === 'current' && 'bg-brand text-on-brand',
                  s === 'todo' && 'bg-sunken text-tx2',
                )}
              >
                {s === 'done' ? <Check className="size-4" aria-hidden /> : f(i + 1)}
              </span>
              <b
                className={cn(
                  'text-sm font-semibold',
                  s === 'current' ? 'text-brand' : s === 'todo' ? 'text-tx2' : 'text-tx',
                )}
              >
                {t(`evStep${i + 1}`)}
              </b>
            </div>
            <div className="bg-sunken rounded-pill h-1.5 overflow-hidden" aria-hidden>
              <div
                className={cn('h-full', s === 'done' ? 'bg-ok' : 'bg-brand')}
                style={{ width: `${s === 'done' ? 100 : s === 'current' ? progressOf[i] : 0}%` }}
              />
            </div>
            <span className="text-tx2 text-xs">{sub[i]}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

const BAR_TONE = ['bg-absent', 'bg-late', 'bg-brand/55', 'bg-brand', 'bg-ok']

function Distribution({ p }: { p: Progress }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const counts = p.distribution.map((d) => Number(d.count))
  const heights = barHeights(counts)
  const rated = counts.reduce((s, c) => s + c, 0)
  return (
    <Card
      title={t('evDistTitle')}
      actions={
        <span className="text-tx2 text-[13px]">
          {p.source === 'results'
            ? t('evDistSubResults', {
                n: formatNumber(p.results, lang),
                avg: p.average === null ? '—' : formatNumber(Number(p.average), lang),
              })
            : t('evDistSub', { done: formatNumber(rated, lang), total: formatNumber(p.participants, lang) })}
        </span>
      }
    >
      <ul className="flex h-48 items-end justify-around gap-3 pt-4" aria-label={t('evDistTitle')}>
        {p.distribution.map((d, i) => (
          <li
            key={d.range}
            className="flex flex-1 flex-col items-center gap-1.5"
            aria-label={t('evDistBar', { range: d.range, n: d.count })}
          >
            <b className="num text-sm">{formatNumber(Number(d.count), lang)}</b>
            <div
              className={cn('w-full max-w-14 rounded-t-md', BAR_TONE[i])}
              style={{ height: heights[i] }}
              aria-hidden
            />
            <span className="text-tx2 num text-xs" dir="ltr">
              {d.range === '<60' ? (lang === 'ar' ? 'أقل من 60' : '< 60') : d.range.replace('-', '–')}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Formula({ cycle, canEdit }: { cycle: Cycle; canEdit: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const criteria = useCriteria()
  const [editing, setEditing] = useState(false)
  const w = asWeights(cycle.weights)
  const autoGroups = new Set(
    (criteria.data ?? []).filter((c) => c.active && c.kind === 'auto').map((c) => c.criteria_group),
  )
  return (
    <Card
      title={canEdit ? t('evFormulaTitle') : t('evFormulaReadOnly')}
      actions={
        canEdit && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {t('evFormulaEdit')}
          </Button>
        )
      }
    >
      <ul className="flex flex-col gap-2.5">
        {GROUPS.map((g) => (
          <li key={g} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2">
              {t(`evGroup_${g}`)}
              {autoGroups.has(g) && (
                <span className="rounded-field bg-tint text-brand px-1.5 text-[11px] font-semibold">{t('evAuto')}</span>
              )}
            </span>
            <b className="num">{formatNumber(w[g], lang)}%</b>
          </li>
        ))}
      </ul>
      <p className="text-tx3 text-xs">{t('evFormulaSnapshot')}</p>
      {editing && <FormulaDialog onClose={() => setEditing(false)} />}
    </Card>
  )
}
