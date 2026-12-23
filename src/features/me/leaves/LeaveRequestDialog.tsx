import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { Modal } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/Field'
import { Select } from '@/components/Select'
import { Alert } from '@/components/Alert'
import { toast } from '@/components/Toast'
import { pick } from '@/features/session/useMe'
import { formatDateShort, formatNumber } from '@/lib/format'
import { leaveErrorKey, toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import {
  ATTACHMENT_MAX,
  ATTACHMENT_TYPES,
  earliestStart,
  latestEnd,
  useLeavePreview,
  useSubmitLeave,
  type Balance,
  type LeaveType,
  type Preview,
} from './api'

const PATH_END = { hr: 'webLeavePathHr', executive: 'webLeavePathExecutive', none: 'webLeavePathNone' } as const

export function LeaveRequestDialog({
  types,
  balances,
  today,
  onClose,
}: {
  types: LeaveType[]
  balances: Map<string, Balance>
  today: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const [type, setType] = useState(types[0]?.id ?? '')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [halfDay, setHalfDay] = useState(false)
  const [part, setPart] = useState<'am' | 'pm'>('am')
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const ty = types.find((x) => x.id === type)
  const single = !!start && (!end || end === start)
  const sick = ty?.code === 'sick'
  const first = earliestStart(ty?.code, today)
  const last = latestEnd(today)
  const past = !!start && start < first
  const effEnd = halfDay ? start : end || start
  const preview = useLeavePreview({ type, start: past ? '' : start, end: effEnd, halfDay })
  const submit = useSubmitLeave()
  const p = preview.data
  const needsFile = !!(ty?.requires_attachment || p?.requires_attachment)
  const canSend =
    !past && !!p && p.can_submit && !preview.isPlaceholderData && (!needsFile || !!file) && !submit.isPending

  const onType = (id: string) => {
    setType(id)
    if (!types.find((x) => x.id === id)?.allows_half_day) setHalfDay(false)
  }

  const onFile = (f: File | undefined) => {
    const problem = !f
      ? null
      : !ATTACHMENT_TYPES.includes(f.type)
        ? t('webLeaveFileType')
        : f.size > ATTACHMENT_MAX
          ? t('webLeaveFileSize')
          : null
    setFileError(problem)
    // a refused file never leaves the previous one attached behind it
    setFile(f && !problem ? f : null)
    if (problem && fileRef.current) fileRef.current.value = ''
  }

  const send = async () => {
    setTried(true)
    if (!canSend) return
    await submit.mutateAsync({ type, start, end: effEnd, halfDay, halfDayPart: halfDay ? part : null, reason, file })
    toast.success(t('webLeaveSent'))
    onClose()
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('webLeaveRequestTitle')} wide>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void send().catch(() => undefined)
        }}
      >
        {submit.error ? <Alert>{t(toAppError(submit.error).key)}</Alert> : null}
        <Field label={t('webLeaveType')}>
          <Select value={type} onChange={(e) => onType(e.target.value)}>
            {types.map((x) => {
              const b = balances.get(x.id)
              return (
                <option key={x.id} value={x.id}>
                  {pick(lang, x.name_ar, x.name_en)}
                  {x.tracks_balance && b ? ` · ${formatNumber(Number(b.available), lang)}` : ''}
                </option>
              )
            })}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('webLeaveFrom')}
            hint={sick ? t('webLeaveSickBack') : undefined}
            error={
              past
                ? t(sick ? 'webLeaveSickBack' : 'webLeavePastDate')
                : tried && !start
                  ? t('commonRequired')
                  : undefined
            }
          >
            <Input
              type="date"
              dir="ltr"
              min={first}
              max={last}
              value={start}
              onChange={(e) => {
                setStart(e.target.value)
                if (end && e.target.value > end) setEnd(e.target.value)
              }}
            />
          </Field>
          <Field label={t('webLeaveTo')}>
            <Input
              type="date"
              dir="ltr"
              min={start || first}
              max={last}
              value={halfDay ? start : end}
              disabled={halfDay}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>
        {ty?.allows_half_day && (single || halfDay) && (
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-brand size-4"
                checked={halfDay}
                onChange={(e) => setHalfDay(e.target.checked)}
              />
              {t('webLeaveHalfDay')}
            </label>
            {halfDay && (
              <Select
                aria-label={t('webLeaveHalfPart')}
                value={part}
                onChange={(e) => setPart(e.target.value as 'am' | 'pm')}
                className="w-auto"
              >
                <option value="am">{t('webLeaveAm')}</option>
                <option value="pm">{t('webLeavePm')}</option>
              </Select>
            )}
          </div>
        )}
        {start && !past && (
          <PreviewBox p={p} loading={preview.isFetching} error={preview.error} start={start} end={effEnd} />
        )}
        <Field label={`${t('webLeaveNoteToManager')} (${t('commonOptional')})`}>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="rounded-control border-bd bg-surface focus-visible:border-brand focus-visible:outline-brand border p-3 text-sm focus-visible:outline-2"
          />
        </Field>
        <Field
          label={needsFile ? t('webLeaveAttachmentRequired') : `${t('webLeaveAttachment')} (${t('commonOptional')})`}
          hint={t('webLeaveFileHint')}
          error={fileError ?? (tried && needsFile && !file ? t('leaveErrAttachmentRequired') : undefined)}
        >
          <input
            ref={fileRef}
            type="file"
            accept={ATTACHMENT_TYPES.join(',')}
            onChange={(e) => onFile(e.target.files?.[0])}
            className="file:rounded-control file:bg-sunken text-sm file:me-3 file:border-0 file:px-3 file:py-2"
          />
        </Field>
        {p && p.approval_path.length > 0 && (
          <p className="text-tx2 text-[13px]">
            {t('webLeavePath')}{' '}
            {p.approval_path
              .map((s) =>
                s.step === 'employee'
                  ? t('webLeavePathYou')
                  : s.step === 'manager'
                    ? t('webLeavePathManager', { name: pick(lang, s.full_name_ar ?? '', s.full_name_en) })
                    : t(PATH_END[s.step]),
              )
              .join(lang === 'ar' ? ' ← ' : ' → ')}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={tried && !canSend}>
            {t('webRegSend')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** Live answer from `leave_request_preview`: working days, balance after, team, errors. */
export function PreviewBox({
  p,
  loading,
  error,
  start,
  end,
}: {
  p: Preview | undefined
  loading: boolean
  error: unknown
  start: string
  end: string
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  if (error) return <Alert>{t(toAppError(error).key)}</Alert>
  if (!p) return <p className="text-tx3 text-sm">{loading ? t('commonLoading') : ''}</p>
  const n = (v: number | null) => formatNumber(Number(v ?? 0), lang)
  return (
    <div aria-live="polite" className={cn('flex flex-col gap-2', loading && 'opacity-60')}>
      <div className="rounded-control bg-sunken flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
        <span>
          <b className="num">{n(p.working_days)}</b> {t('webLeaveWorkingDays', { count: Number(p.working_days) })} ·{' '}
          {start === end
            ? formatDateShort(start, lang)
            : `${formatDateShort(start, lang)} – ${formatDateShort(end, lang)}`}
        </span>
        {p.tracks_balance && p.balance_after !== null && (
          <span>
            {t(p.projected ? 'webLeaveBalanceAfterProjected' : 'webLeaveBalanceAfter')}{' '}
            <b className="num">{n(p.balance_after)}</b>
          </span>
        )}
      </div>
      {p.errors.map((e) => (
        <Alert key={e}>{t(leaveErrorKey(e))}</Alert>
      ))}
      {p.conflicts.length > 0 && p.team && (
        <p
          className={cn(
            'rounded-control flex items-start gap-2 px-4 py-3 text-[13px]',
            p.team.ok ? 'bg-late-bg text-late-tx' : 'bg-absent-bg text-absent-tx',
          )}
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {p.conflicts
              .map((c) =>
                t('webLeaveConflict', {
                  name: pick(lang, c.full_name_ar ?? '', c.full_name_en),
                  date: formatDateShort(c.start_date, lang),
                }),
              )
              .join(' ')}{' '}
            {t(p.team.ok ? 'webLeaveTeamOk' : 'webLeaveTeamShort', {
              present: n(p.team.min_present),
              size: n(p.team.size),
              min: n(p.team.min_presence),
            })}
          </span>
        </p>
      )}
      {p.can_submit && p.errors.length === 0 && p.conflicts.length === 0 && (
        <p className="text-ok-tx flex items-center gap-2 text-[13px]">
          <CheckCircle2 className="size-4" aria-hidden /> {t('webLeaveLooksGood')}
        </p>
      )}
    </div>
  )
}
