import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { PageHeader, Card } from '@/components/PageHeader'
import { KpiTile } from '@/components/KpiTile'
import { StatusChip, ChannelBadge, Dot, STATUS, type Tone } from '@/components/StatusChip'
import { QueryState, EmptyState } from '@/components/States'
import { Modal } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/Field'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { Alert } from '@/components/Alert'
import { toast } from '@/components/Toast'
import { useMe } from '@/features/session/useMe'
import {
  formatDateLong,
  formatMonth,
  formatNumber,
  formatTimeParts,
  localDateKey,
  zonedTimeInput,
  zonedToIso,
} from '@/lib/format'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import {
  isNextDay,
  monthRange,
  REG_MAX_DAYS,
  shiftDate,
  summarize,
  tooLong,
  useMyMonth,
  useSubmitRegularization,
  type MonthDay,
} from './api'

export default function MyAttendancePage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const me = useMe().data
  const tz = me?.tenant?.timezone ?? 'Africa/Cairo'
  const thisMonth = localDateKey(new Date(), tz).slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const q = useMyMonth(month)
  const [reg, setReg] = useState<MonthDay | null>(null)
  const oldest = shiftDate(localDateKey(new Date(), tz), -REG_MAX_DAYS)
  const hm = (min: number) => {
    const m = Math.max(0, Math.round(min))
    return `${t('commonHoursShort', { n: Math.floor(m / 60) })} ${t('commonMinutesShort', { n: m % 60 })}`
  }

  return (
    <>
      <PageHeader
        title={t('webMyAttendanceTitle')}
        actions={<MonthSwitcher month={month} onChange={setMonth} max={thisMonth} />}
      />
      <QueryState query={q}>
        {(data) => {
          const s = summarize(data.days)
          return (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <KpiTile label={t('statusPresent')} value={s.present} tone="ok" />
                <KpiTile label={t('statusLate')} value={s.late} tone="late" />
                <KpiTile label={t('statusAbsent')} value={s.absent} tone="absent" />
                <KpiTile label={t('webHoursTotal')} value={<span dir="auto">{hm(s.worked)}</span>} />
              </div>
              <div className="flex flex-wrap items-start gap-5">
                <Card title={t('webCalendar')} className="flex-[1_1_340px]">
                  <MonthCalendar
                    month={month}
                    days={data.days}
                    holidays={data.holidays.map((h) => h.date)}
                    weekend={me?.tenant?.weekendDays ?? [5, 6]}
                    today={localDateKey(new Date(), tz)}
                  />
                </Card>
                <Card title={t('webDaysList')} className="flex-[2_1_480px]">
                  {data.days.length === 0 ? (
                    <EmptyState />
                  ) : (
                    <ul className="divide-bd flex flex-col divide-y">
                      {data.days.map((d) => {
                        const pending = data.regs.find(
                          (r) =>
                            r.work_date === d.work_date &&
                            (r.status === 'pending_manager' || r.status === 'pending_hr'),
                        )
                        const tin = d.first_in ? formatTimeParts(d.first_in, lang, tz) : null
                        const tout = d.last_out ? formatTimeParts(d.last_out, lang, tz) : null
                        const missingOut = !!d.first_in && !d.last_out && d.work_date < localDateKey(new Date(), tz)
                        return (
                          <li key={d.work_date} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <b className="text-sm font-semibold">{formatDateLong(d.work_date, lang)}</b>
                              <span className="text-tx2 text-[13px]">
                                {tin && tout ? (
                                  <>
                                    <span className="num">{tin.time}</span> – <span className="num">{tout.time}</span> ·{' '}
                                    <span className="num">
                                      <span dir="auto">{hm(d.worked_minutes)}</span>
                                    </span>
                                  </>
                                ) : tin ? (
                                  <>
                                    {t('webInAt')} <span className="num">{tin.time}</span> · {t('webNoCheckout')}
                                  </>
                                ) : (
                                  '—'
                                )}
                              </span>
                            </div>
                            <ChannelBadge channel={data.webDates.has(d.work_date) ? 'web' : null} />
                            <StatusChip
                              status={d.status}
                              size="sm"
                              label={
                                d.status === 'late' && d.late_minutes
                                  ? `${t('statusLate')} ${t('commonMinutesShort', { n: d.late_minutes })}`
                                  : d.status === 'absent' && d.half_leave
                                    ? t('webHalfAbsent')
                                    : d.status === 'half_day' && d.late_minutes
                                      ? t('webHalfLate', { m: t('commonMinutesShort', { n: d.late_minutes }) })
                                      : undefined
                              }
                            />
                            {pending ? (
                              <StatusChip tone="late" size="sm" label={t('webRegPending')} />
                            ) : (d.needs_regularization || missingOut) && d.work_date < oldest ? (
                              <span className="text-tx3 text-xs">
                                {t('webRegExpired', { n: formatNumber(REG_MAX_DAYS, lang) })}
                              </span>
                            ) : d.needs_regularization || missingOut ? (
                              <Button size="sm" variant="outline" onClick={() => setReg(d)}>
                                {t('webRegRequest')}
                              </Button>
                            ) : null}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </Card>
              </div>
            </>
          )
        }}
      </QueryState>
      {reg && <RegularizationDialog day={reg} tz={tz} onClose={() => setReg(null)} />}
    </>
  )
}

const CAL_LEGEND: { tone: Tone; key: string }[] = [
  { tone: 'ok', key: 'statusPresent' },
  { tone: 'late', key: 'statusLate' },
  { tone: 'absent', key: 'statusAbsent' },
  { tone: 'leave', key: 'statusLeave' },
  { tone: 'remote', key: 'statusRemote' },
]

/** Month grid starting Saturday (mobile Attendance board), dot + label per day. */
export function MonthCalendar({
  month,
  days,
  holidays,
  weekend,
  today,
}: {
  month: string
  days: MonthDay[]
  holidays: string[]
  weekend: number[]
  today: string
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const [from, to] = monthRange(month)
  const byDate = new Map(days.map((d) => [d.work_date, d]))
  const first = new Date(`${from}T12:00:00Z`)
  const lead = (first.getUTCDay() - 6 + 7) % 7
  const count = Number(to.slice(8))
  const wd = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
  const heads = Array.from({ length: 7 }, (_, i) => wd.format(new Date(Date.UTC(2026, 11, 5 + i, 12)))) // 5 Dec 2026 = Saturday
  return (
    <div className="flex flex-col gap-3">
      <div role="grid" aria-label={formatMonth(month, lang)} className="grid grid-cols-7 gap-1 text-center">
        {heads.map((h) => (
          <span key={h} role="columnheader" className="text-tx3 pb-1 text-xs">
            {h}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`
          const d = byDate.get(date)
          const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
          const off = weekend.includes(dow) || holidays.includes(date)
          const st = d ? STATUS[d.status] : undefined
          const label = d
            ? t(st?.key ?? 'commonEmpty')
            : off
              ? t(holidays.includes(date) ? 'statusHoliday' : 'statusWeekend')
              : ''
          return (
            <span
              key={date}
              role="gridcell"
              aria-label={`${i + 1}${label ? `: ${label}` : ''}`}
              className={cn(
                'rounded-control flex aspect-square flex-col items-center justify-center gap-1 text-sm',
                off && 'text-tx3',
                date === today && 'ring-brand ring-2',
                d && 'bg-sunken/60',
              )}
            >
              <span className="num text-[13px] font-semibold">{i + 1}</span>
              {st ? <Dot tone={st.tone} /> : <span className="size-2" />}
            </span>
          )
        })}
      </div>
      <ul className="text-tx2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {CAL_LEGEND.map((l) => (
          <li key={l.key} className="flex items-center gap-1.5">
            <Dot tone={l.tone} /> {t(l.key)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function RegularizationDialog({ day, tz, onClose }: { day: MonthDay; tz: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const submit = useSubmitRegularization()
  const schema = z
    .object({ inTime: z.string(), outTime: z.string(), reason: z.string().trim().min(3, t('commonRequired')) })
    .refine((v) => v.inTime || v.outTime, { path: ['outTime'], message: t('webRegNeedTime') })
    .refine((v) => !tooLong(v.inTime, v.outTime), { path: ['outTime'], message: t('errRegTooLong') })
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      inTime: day.first_in ? zonedTimeInput(day.first_in, tz) : '',
      outTime: day.last_out ? zonedTimeInput(day.last_out, tz) : '',
      reason: '',
    },
  })
  const [inTime, outTime] = useWatch({ control: form.control, name: ['inTime', 'outTime'] })
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await submit.mutateAsync({
        workDate: day.work_date,
        requestedIn: v.inTime ? zonedToIso(day.work_date, v.inTime, tz) : null,
        requestedOut: v.outTime
          ? zonedToIso(isNextDay(v.inTime, v.outTime) ? shiftDate(day.work_date, 1) : day.work_date, v.outTime, tz)
          : null,
        reason: v.reason,
      })
    } catch {
      return // shown above the form (submit.error)
    }
    toast.success(t('webRegSent'))
    onClose()
  })
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('webRegRequest')}>
      <p className="text-tx2 text-sm">{formatDateLong(day.work_date, lang)}</p>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {submit.error ? <Alert>{t(toAppError(submit.error).key)}</Alert> : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('webRegIn')}>
            <Input type="time" dir="ltr" {...form.register('inTime')} />
          </Field>
          <Field
            label={t('webRegOut')}
            hint={isNextDay(inTime, outTime) ? t('webRegNextDay') : undefined}
            error={form.formState.errors.outTime?.message}
          >
            <Input type="time" dir="ltr" {...form.register('outTime')} />
          </Field>
        </div>
        <Field label={t('commonReason')} error={form.formState.errors.reason?.message}>
          <textarea
            rows={3}
            className="rounded-control border-bd bg-surface focus-visible:border-brand focus-visible:outline-brand border p-3 text-sm focus-visible:outline-2"
            {...form.register('reason')}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {t('webRegSend')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
