import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2 } from 'lucide-react'
import { Card, PageHeader } from '@/components/PageHeader'
import { StatusChip } from '@/components/StatusChip'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useDirectory } from '@/features/org/useDirectory'
import { pick } from '@/features/session/useMe'
import { useCriteria, type Criterion } from '@/features/evaluations/api'
import { BAND, GROUPS, asWeights, cycleTitle, weightsTotal, type Group } from '@/features/evaluations/logic'
import { formatDateShort, formatNumber } from '@/lib/format'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { useFormActions, useMyEvaluations, type MyForm, type MyResult } from './api'
import { isAutoCriterion, missingScores } from './evalLogic'

export default function MyEvaluationPage() {
  const { t } = useTranslation()
  const q = useMyEvaluations()
  const crit = useCriteria()
  const dir = useDirectory()
  const { lang } = usePreferences()
  const [open, setOpen] = useState<string | null>(null)

  if (q.isPending || crit.isPending) return <LoadingBlock />
  if (q.error || crit.error)
    return <ErrorState error={q.error ?? crit.error} onRetry={() => void (q.refetch(), crit.refetch())} />
  const criteria = (crit.data ?? []).filter((c) => c.active)
  const forms = q.data!.forms.filter((f) => f.kind === f.cycle!.stage)
  const self = forms.filter((f) => f.kind === 'self')
  const team = forms.filter((f) => f.kind === 'manager')
  const current = forms.find((f) => f.id === open)
  const nameOf = (id: string) => {
    const p = dir.data?.byId.get(id)
    return p ? pick(lang, p.full_name_ar, p.full_name_en) : '…'
  }

  return (
    <>
      <PageHeader title={t('meEvTitle')} subtitle={t('meEvSubtitle')} />
      {current ? (
        <ScoreForm
          key={current.id}
          form={current}
          criteria={criteria}
          who={current.kind === 'self' ? t('meEvSelfTitle') : nameOf(current.employee_id)}
          onClose={() => setOpen(null)}
        />
      ) : (
        <>
          <Card title={t('meEvSelfTitle')}>
            {self.length === 0 ? (
              <EmptyState title={t('meEvNoSelf')} />
            ) : (
              <FormList forms={self} onOpen={setOpen} label={() => t('meEvSelfTitle')} />
            )}
          </Card>
          {team.length > 0 && (
            <Card title={t('meEvTeamTitle')}>
              <FormList forms={team} onOpen={setOpen} label={(f) => nameOf(f.employee_id)} />
            </Card>
          )}
          <Card title={t('meEvResults')}>
            {q.data!.results.length === 0 ? (
              <EmptyState title={t('meEvNoResults')} />
            ) : (
              <ul className="flex flex-col gap-4">
                {q.data!.results.map((r) => (
                  <ResultCard key={r.id} r={r} />
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  )
}

function FormList({ forms, onOpen, label }: { forms: MyForm[]; onOpen: (id: string) => void; label: (f: MyForm) => string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  return (
    <ul className="divide-bd flex flex-col divide-y">
      {forms.map((f) => {
        const due = f.cycle!.deadlines?.[f.kind as 'self' | 'manager']
        return (
          <li key={f.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <b className="font-semibold">{label(f)}</b>
              <span className="text-tx3 text-xs">
                {cycleTitle(f.cycle!, t, lang)}
                {due ? ` · ${t('meEvDue', { date: formatDateShort(due, lang) })}` : ''}
              </span>
            </div>
            {f.status === 'submitted' ? (
              <StatusChip tone="ok" label={t('meEvSubmitted')} />
            ) : (
              <StatusChip tone="late" label={t('meEvPending')} />
            )}
            <Button variant={f.status === 'submitted' ? 'outline' : 'primary'} size="sm" onClick={() => onOpen(f.id)}>
              {f.status === 'submitted' ? t('meEvView') : t('meEvFill')}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}

function ScoreForm({
  form,
  criteria,
  who,
  onClose,
}: {
  form: MyForm
  criteria: Criterion[]
  who: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const { saveDraft, submit } = useFormActions()
  const [scores, setScores] = useState<Record<string, number>>(form.scores ?? {})
  const [notes, setNotes] = useState(form.notes ?? '')
  const [plan, setPlan] = useState(form.development_plan ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const done = form.status === 'submitted'
  const weights = asWeights(form.cycle!.weights)
  const missing = missingScores(criteria, scores)
  const payload = { id: form.id, scores, notes: notes.trim(), plan: plan.trim() }

  const onSave = async () => {
    setError(null)
    try {
      await saveDraft.mutateAsync(payload)
      toast.success(t('commonSaved'))
    } catch (e) {
      setError(t(toAppError(e).key))
    }
  }
  const onSubmit = async () => {
    try {
      await submit.mutateAsync(payload)
      toast.success(t('meEvSubmittedToast'))
      onClose()
    } catch (e) {
      setError(t(toAppError(e).key))
    }
  }

  return (
    <Card
      title={
        <span className="flex flex-col">
          <span>{who}</span>
          <span className="text-tx3 text-xs font-normal">{cycleTitle(form.cycle!, t, lang)}</span>
        </span>
      }
      actions={
        <Button variant="ghost" onClick={onClose}>
          {t('meEvBack')}
        </Button>
      }
    >
      {done && (
        <p role="status" className="rounded-card bg-ok-bg text-ok-tx flex items-center gap-2 p-3 text-sm">
          <CheckCircle2 className="size-4" aria-hidden />
          {t('meEvDoneNote')}
          {form.total !== null && <b className="num ms-auto">{formatNumber(form.total, lang)} / 100</b>}
        </p>
      )}
      {GROUPS.filter((g) => criteria.some((c) => c.criteria_group === g)).map((g) => (
        <fieldset key={g} className="border-bd flex flex-col gap-2 rounded-card border p-4">
          <legend className="px-1 font-semibold">
            {t(`evGroup_${g}`)} <span className="text-tx3 num text-xs">({formatNumber(weights[g as Group], lang)}%)</span>
          </legend>
          {criteria
            .filter((c) => c.criteria_group === g)
            .map((c) => {
              const name = pick(lang, c.name_ar, c.name_en)
              if (isAutoCriterion(c))
                return (
                  <div key={c.id} className="flex items-center justify-between gap-3 py-1 text-sm">
                    <span>{name}</span>
                    <StatusChip tone="brand" size="sm" label={t('meEvAuto')} />
                  </div>
                )
              return (
                <div key={c.id} role="radiogroup" aria-label={name} className="flex flex-wrap items-center justify-between gap-3 py-1 text-sm">
                  <span className={cn(!done && missing.includes(c.id) && error && 'text-absent-tx')}>{name}</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={scores[c.id] === v}
                        aria-label={`${name}: ${v}`}
                        disabled={done}
                        onClick={() => setScores((s) => ({ ...s, [c.id]: v }))}
                        className={cn(
                          'num size-9 rounded-md border text-sm font-semibold transition-colors',
                          scores[c.id] === v ? 'bg-brand border-brand text-white' : 'border-bd hover:bg-tint',
                          done && 'cursor-default opacity-80',
                        )}
                      >
                        {formatNumber(v, lang)}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
        </fieldset>
      ))}
      <p className="text-tx3 text-xs">{t('meEvScale')}</p>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">{t('commonNote')}</span>
        <textarea
          className="border-bd bg-surface min-h-20 rounded-md border p-2"
          value={notes}
          disabled={done}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {form.kind === 'manager' && (
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{t('meEvPlan')}</span>
          <textarea
            className="border-bd bg-surface min-h-20 rounded-md border p-2"
            value={plan}
            disabled={done}
            onChange={(e) => setPlan(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="text-absent-tx text-sm">
          {error}
        </p>
      )}
      {!done && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={saveDraft.isPending} onClick={() => void onSave()}>
            {t('meTsSaveDraft')}
          </Button>
          <Button
            disabled={submit.isPending}
            onClick={() => (missing.length ? setError(t('meEvMissing', { count: missing.length })) : setConfirm(true))}
          >
            {t('meEvSubmit')}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('meEvSubmit')}
        body={t('meEvSubmitConfirm')}
        confirmLabel={t('meEvSubmit')}
        onConfirm={onSubmit}
      />
    </Card>
  )
}

function ResultCard({ r }: { r: MyResult }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const band = r.band ? BAND[r.band] : undefined
  const weights = asWeights(r.cycle?.weights)
  const sum = weightsTotal(weights) || 100
  return (
    <li className="border-bd flex flex-col gap-3 rounded-card border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <b className="font-semibold">{r.cycle ? cycleTitle(r.cycle, t, lang) : '—'}</b>
        {band && <StatusChip tone={band.tone} label={t(band.key)} />}
        <span className="num font-display ms-auto text-2xl font-semibold">
          {formatNumber(r.final_total, lang)}
          <span className="text-tx3 text-sm"> / 100</span>
        </span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2" aria-label={t('meEvBreakdown')}>
        {GROUPS.filter((g) => weights[g] > 0).map((g) => {
          const pts = Number(r.breakdown?.[g] ?? 0)
          const max = Math.round(((weights[g] * 100) / sum) * 10) / 10
          return (
            <li key={g} className="flex flex-col gap-1 text-sm">
              <span className="flex justify-between">
                <span className="text-tx2">{t(`evGroup_${g}`)}</span>
                <span className="num">
                  {formatNumber(pts, lang)} / {formatNumber(max, lang)}
                </span>
              </span>
              <span className="bg-tint h-1.5 overflow-hidden rounded-full">
                <span
                  className="bg-brand block h-full rounded-full"
                  style={{ width: `${Math.min(100, (pts / max) * 100)}%` }}
                />
              </span>
            </li>
          )
        })}
      </ul>
      {r.manager_note && (
        <blockquote className="bg-tint rounded-card p-3 text-sm">
          <b className="block text-xs">{t('meEvManagerNote')}</b>
          {r.manager_note}
        </blockquote>
      )}
    </li>
  )
}
