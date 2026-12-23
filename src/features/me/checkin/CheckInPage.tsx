import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Fingerprint, LogOut, LocateFixed, Minus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusChip } from '@/components/StatusChip'
import { MapCard } from '@/components/MapCard'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Select } from '@/components/Select'
import { ErrorState, Skeleton } from '@/components/States'
import { useSession } from '@/features/auth/AuthProvider'
import { useMe, pick } from '@/features/session/useMe'
import { ConsentGate } from '@/features/me/consent/ConsentGate'
import { formatDateLong, formatDuration, formatNumber, formatTimeParts } from '@/lib/format'
import { getPositionOnce, type GeoFailure } from '@/lib/geolocation'
import { rejectReasonKey, toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import {
  useCheckIn,
  useCheckInContext,
  useIdempotencyKey,
  useServerClock,
  type CheckInContext,
  type Receipt,
} from './api'
import { assess, dayState, greeting, localMinutes, shiftMinutes, timeToMinutes, type Assessment } from './logic'
import { LocationBox } from './LocationBox'
import { PermissionHelp } from './PermissionHelp'
import { WeekCard } from './WeekCard'

type Outcome =
  { type: 'receipt'; r: Receipt } | { type: 'error'; key: string } | { type: 'geo'; reason: GeoFailure } | null
type Pos = { lat: number; lng: number; accuracy: number }

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

export default function CheckInPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const me = useMe()
  const clock = useServerClock()
  const ctx = useCheckInContext(clock.now)
  const tz = me.data?.tenant?.timezone ?? 'Africa/Cairo'
  const name = pick(lang, me.data?.nameAr, me.data?.nameEn).split(' ')[0] ?? ''
  const today = ctx.data?.today
  const state = ctx.data ? dayState(ctx.data.todayEvents) : null
  const todayRow = ctx.data?.week.find((d) => d.date === today)
  const shift = ctx.data?.shift

  const pill =
    state?.state === 'checked_out' ? (
      <StatusChip status="checked_out" />
    ) : state?.state === 'checked_in' ? (
      <StatusChip
        status={todayRow?.status === 'late' ? 'late' : todayRow?.status === 'remote' ? 'remote' : 'present'}
      />
    ) : state ? (
      <StatusChip status="not_checked_in" label={t('webPillNotCheckedIn')} />
    ) : null

  const subtitle = [
    clock.now ? formatDateLong(clock.now, lang, tz) : null,
    shift
      ? `${pick(lang, shift.nameAr, shift.nameEn)} ${shift.start ? `${shift.start.slice(0, 5)} – ${shift.end?.slice(0, 5) ?? ''}` : ''}`.trim()
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-[28px] leading-tight font-semibold">
            {clock.now && name ? t(greeting(clock.now, tz), { name }) : <Skeleton className="h-9 w-64" />}
          </h1>
          <span className="text-tx2 text-sm">{subtitle}</span>
        </div>
        {pill}
      </div>
      {ctx.error || clock.error ? (
        <ErrorState error={ctx.error ?? clock.error} onRetry={() => void ctx.refetch()} />
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <div className="min-w-0 flex-[3_1_560px]">
            <ConsentGate>
              {ctx.data && clock.now ? (
                <CheckInPanel ctx={ctx.data} now={clock.now} tz={tz} />
              ) : (
                <Skeleton className="rounded-card-lg h-[460px]" />
              )}
            </ConsentGate>
          </div>
          <aside className="flex min-w-0 flex-[2_1_360px] flex-col gap-5">
            {ctx.data && today ? (
              <WeekCard
                days={ctx.data.week}
                today={today}
                timeZone={tz}
                targetMinutes={
                  shiftMinutes(shift?.start ?? null, shift?.end ?? null, shift?.required ?? null) * ctx.data.week.length
                }
              />
            ) : (
              <Skeleton className="rounded-card-lg h-72" />
            )}
          </aside>
        </div>
      )}
    </>
  )
}

function CheckInPanel({ ctx, now, tz }: { ctx: CheckInContext; now: Date; tz: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const session = useSession()
  const me = useMe().data
  const online = useOnline()
  const checkIn = useCheckIn()
  const key = useIdempotencyKey()
  const [pos, setPos] = useState<Pos | null>(null)
  const [busy, setBusy] = useState<'locating' | 'sending' | null>(null)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [exceptionOpen, setExceptionOpen] = useState(false)
  const [siteId, setSiteId] = useState<string>('')

  const settings = (me?.tenant?.settings ?? {}) as {
    web_check_in_enabled?: boolean
    web_accuracy_limit_m?: number | null
    geofence?: { accuracy_limit_m?: number; out_of_zone_policy?: string }
  }
  const enabled = settings.web_check_in_enabled !== false
  const limits = {
    tenantAccuracy: settings.geofence?.accuracy_limit_m ?? 50,
    webAccuracy: settings.web_accuracy_limit_m ?? null,
    tenantPolicy: (settings.geofence?.out_of_zone_policy === 'reject' ? 'reject' : 'exception') as
      'reject' | 'exception',
  }
  const sites = ctx.mode === 'field' && siteId ? ctx.sites.filter((s) => s.id === siteId) : ctx.sites
  const a: Assessment | null = pos ? assess(pos, sites, ctx.mode, limits) : null
  const { state, lastIn } = dayState(ctx.todayEvents)
  const kind: 'in' | 'out' = state === 'checked_in' ? 'out' : 'in'
  const tp = formatTimeParts(now, lang, tz)

  const locate = async (): Promise<Pos | null> => {
    setBusy('locating')
    const g = await getPositionOnce()
    setBusy(null)
    if (!g.ok) {
      setOutcome({ type: 'geo', reason: g.reason })
      return null
    }
    const p = { lat: g.lat, lng: g.lng, accuracy: g.accuracy }
    setPos(p)
    return p
  }

  const press = async (reason?: string) => {
    if (!online) return setOutcome({ type: 'error', key: 'errOffline' })
    setOutcome(null)
    const p = await locate()
    if (!p) return
    setBusy('sending')
    try {
      const r = await checkIn.mutateAsync({
        kind,
        lat: p.lat,
        lng: p.lng,
        accuracy: p.accuracy,
        idempotencyKey: key.get(),
        exceptionReason: reason,
        siteId: ctx.mode === 'field' ? siteId || ctx.sites[0]?.id : undefined,
      })
      key.reset()
      setOutcome({ type: 'receipt', r })
    } catch (e) {
      const err = toAppError(e)
      if (!err.transient) key.reset() // a retry of a transient failure keeps the same key (no duplicate)
      setOutcome({ type: 'error', key: err.key === 'errUnexpected' ? 'webCheckInFailed' : err.key })
    } finally {
      setBusy(null)
    }
  }

  const onMain = () => {
    if (kind === 'in' && a && a.inside === false && a.policy === 'exception' && ctx.mode !== 'remote')
      setExceptionOpen(true)
    else void press()
  }

  // minutes to shift start / worked counter
  const startMin = timeToMinutes(ctx.shift?.start)
  const isWeekend = (me?.tenant?.weekendDays ?? [5, 6]).includes(new Date(`${ctx.today}T12:00:00Z`).getUTCDay())
  const nowMin = localMinutes(now, tz)
  const todayWorked = ctx.week.find((d) => d.date === ctx.today)?.worked ?? 0
  const workedNow =
    state === 'checked_in' && lastIn
      ? todayWorked + Math.max(0, Math.floor((now.getTime() - new Date(lastIn).getTime()) / 60000))
      : todayWorked

  const box = renderBox()
  function renderBox() {
    if (!enabled) return <LocationBox tone="holiday" title={t('rejectWebDisabled')} />
    if (!online)
      return (
        <LocationBox tone="absent" title={t('errOffline')}>
          {t('webOfflineBody')}
        </LocationBox>
      )
    if (outcome?.type === 'geo') {
      if (outcome.reason === 'denied')
        return (
          <LocationBox tone="absent" title={t('webGeoDenied')} action={<PermissionHelp />}>
            {t('webGeoDeniedBody')}
          </LocationBox>
        )
      if (outcome.reason === 'timeout' || outcome.reason === 'unavailable')
        return (
          <LocationBox tone="late" title={t(outcome.reason === 'timeout' ? 'webGeoTimeout' : 'webGeoUnavailable')}>
            {t('webGeoRetryBody')}
          </LocationBox>
        )
      return (
        <LocationBox tone="absent" title={t(outcome.reason === 'insecure' ? 'webGeoInsecure' : 'webGeoUnsupported')} />
      )
    }
    if (outcome?.type === 'error') {
      return (
        <LocationBox tone={outcome.key === 'errOffline' ? 'absent' : 'late'} title={t(outcome.key)}>
          {outcome.key === 'errOffline'
            ? t('webOfflineBody')
            : outcome.key === 'webCheckInFailed'
              ? t('webCheckInFailedBody')
              : null}
        </LocationBox>
      )
    }
    if (outcome?.type === 'receipt') {
      const r = outcome.r
      const rt = formatTimeParts(r.server_time, lang, tz)
      const where = r.site ? `${pick(lang, r.site.name_ar, r.site.name_en)} · ` : ''
      const dist =
        r.distance_m !== null ? t('webDistanceFromCenter', { m: formatNumber(Math.round(r.distance_m), lang) }) : ''
      if (r.result === 'accepted')
        return (
          <LocationBox
            tone="ok"
            title={t(r.kind === 'in' ? 'webReceiptIn' : 'webReceiptOut', { time: `${rt.time} ${rt.period}` })}
          >
            {where}
            {dist}
            {/* checked out while the out-of-zone check-in still waits for a decision */}
            {r.kind === 'out' && r.day && !r.day.first_in && (
              <span className="block">{t('webReceiptOutInPending')}</span>
            )}
          </LocationBox>
        )
      if (r.result === 'pending_exception')
        return (
          <LocationBox tone="late" title={t('webReceiptPending')}>
            {t(r.kind === 'in' ? 'webReceiptPendingBody' : 'webReceiptPendingOutBody')}
          </LocationBox>
        )
      const reason = r.reject_reason ?? ''
      const canAsk = reason === 'outside_zone' && (a?.policy ?? limits.tenantPolicy) === 'exception'
      return (
        <LocationBox
          tone="absent"
          title={
            reason === 'outside_zone' && r.distance_m !== null
              ? t('webOutsideZoneDist', { m: formatNumber(Math.round(r.distance_m), lang) })
              : t(rejectReasonKey(reason))
          }
          action={
            canAsk ? (
              <Button size="sm" variant="outline" className="self-start" onClick={() => setExceptionOpen(true)}>
                {t('webAskException')}
              </Button>
            ) : null
          }
        >
          {reason === 'outside_zone'
            ? t(canAsk ? 'webOutsideExceptionBody' : 'webOutsideRejectBody')
            : reason === 'gps_too_weak'
              ? null
              : null}
        </LocationBox>
      )
    }
    if (a && pos) {
      const acc = formatNumber(Math.round(pos.accuracy), lang)
      if (ctx.mode === 'remote')
        return (
          <LocationBox tone="remote" title={t('webRemoteDay')}>
            {t('webRemoteDayBody')}
          </LocationBox>
        )
      if (!a.accuracyOk)
        return (
          <LocationBox
            tone="late"
            title={t('webAccuracyWeak', {
              acc:
                pos.accuracy >= 1000
                  ? `${formatNumber(Math.round(pos.accuracy / 100) / 10, lang)} ${t('webKm')}`
                  : `${acc} ${t('commonMetersShort')}`,
            })}
          >
            {t('webAccuracyWeakBody')}
          </LocationBox>
        )
      if (!a.site) return <LocationBox tone="absent" title={t('rejectNoSiteAssigned')} />
      const siteName = pick(lang, a.site.nameAr, a.site.nameEn)
      if (a.inside)
        return (
          <LocationBox tone="ok" title={t('webInsideZone')}>
            {siteName} · {t('webDistanceFromCenter', { m: formatNumber(a.distance ?? 0, lang) })} ·{' '}
            {t('webAccuracy', { acc })}
          </LocationBox>
        )
      return (
        <LocationBox
          tone="absent"
          title={t('webOutsideZoneDist', { m: formatNumber(a.distance ?? 0, lang) })}
          action={
            a.policy === 'exception' ? (
              <Button size="sm" variant="outline" className="self-start" onClick={() => setExceptionOpen(true)}>
                {t('webAskException')}
              </Button>
            ) : null
          }
        >
          {t(a.policy === 'exception' ? 'webOutsideExceptionBody' : 'webOutsideRejectBody')}
        </LocationBox>
      )
    }
    if (state === 'checked_out') return <LocationBox tone="brand" title={t('webDayDone')} />
    return (
      <LocationBox tone="holiday" title={t('webLocateFirst')}>
        {ctx.mode === 'remote' ? t('webRemoteDayBody') : t('webLocateFirstBody')}
      </LocationBox>
    )
  }

  const disabled = !enabled || busy !== null
  const check = (ok: boolean | null, label: string) => (
    <li className="flex items-center gap-1.5">
      {ok === null ? (
        <Minus className="text-tx3 size-4" aria-hidden />
      ) : ok ? (
        <Check className="text-ok size-4" aria-hidden />
      ) : (
        <X className="text-absent size-4" aria-hidden />
      )}
      <span>
        {label}
        <span className="sr-only">: {ok === null ? t('webCheckUnknown') : ok ? t('commonYes') : t('commonNo')}</span>
      </span>
    </li>
  )

  return (
    <section
      aria-label={t('webCheckInSection')}
      className="rounded-card-lg border-bd bg-surface flex flex-col overflow-hidden border"
    >
      <div className="flex flex-wrap">
        <div className="flex flex-[1_1_300px] flex-col gap-4.5 p-7">
          <div className="flex flex-col gap-1">
            <span className="text-tx2 text-[13px]">{t('webServerClock')}</span>
            <b className="num full:text-[76px] text-start text-[64px] leading-none" aria-live="off">
              {tp.time}
              <span className="text-tx3 text-[22px] font-medium"> {tp.period}</span>
            </b>
            <span className="text-tx2 text-sm">
              {state === 'checked_in' ? (
                <>
                  {t('webWorkedSoFar')} <b className="num text-tx">{formatDuration(workedNow)}</b>
                </>
              ) : isWeekend ? (
                t('webWeekendToday')
              ) : state === 'not_checked_in' && startMin !== null ? (
                startMin - nowMin > 0 ? (
                  <>{t('webMinutesToShift', { n: startMin - nowMin })}</>
                ) : (
                  <>{t('webMinutesSinceShift', { n: nowMin - startMin })}</>
                )
              ) : null}
            </span>
          </div>
          {box}
          {ctx.mode === 'field' && ctx.sites.length > 1 && (
            <label className="text-tx2 flex flex-col gap-1.5 text-[13px] font-medium">
              {t('webPickSite')}
              <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                <option value="">{t('webNearestSite')}</option>
                {ctx.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {pick(lang, s.nameAr, s.nameEn)}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {enabled && (
            <Button size="lg" className="h-15 rounded-[14px] text-[17px]" disabled={disabled} onClick={onMain}>
              {kind === 'in' ? (
                <Fingerprint className="size-5" aria-hidden />
              ) : (
                <LogOut className="size-5" aria-hidden />
              )}
              {busy === 'locating'
                ? t('webLocating')
                : busy === 'sending'
                  ? t('commonLoading')
                  : t(kind === 'in' ? 'webCheckInAction' : 'webCheckOutAction')}
            </Button>
          )}
          <div className="flex flex-wrap gap-2.5">
            {enabled && (
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => void locate().then(() => setOutcome((o) => (o?.type === 'geo' ? o : null)))}
              >
                <LocateFixed className="size-4" aria-hidden />
                {t('webRefreshLocation')}
              </Button>
            )}
            <span className="text-tx2 min-w-45 flex-1 self-center text-xs leading-relaxed">{t('webPrivacyLine')}</span>
          </div>
        </div>
        <MapCard
          label={t('webMapLabel')}
          className="min-h-95 flex-[1_1_300px]"
          circles={
            ctx.mode === 'remote'
              ? []
              : sites.map((s) => ({
                  id: s.id,
                  lat: s.lat,
                  lng: s.lng,
                  radius: s.radius,
                  label: pick(lang, s.nameAr, s.nameEn),
                }))
          }
          me={pos}
        />
      </div>
      <ul className="border-bd text-tx2 flex flex-wrap gap-x-6 gap-y-2 border-t px-7 py-3.5 text-[13px]">
        {check(session ? true : false, t('webCheckAccount'))}
        {check(true, t('webCheckServerTime'))}
        {check(ctx.mode === 'remote' ? null : a ? !!a.inside : null, t('webCheckInsideZone'))}
        {check(a ? a.accuracyOk : null, t('webCheckAccuracy'))}
      </ul>
      <ConfirmDialog
        open={exceptionOpen}
        onOpenChange={setExceptionOpen}
        title={t('webExceptionTitle')}
        body={t('webExceptionBody')}
        note="required"
        confirmLabel={t('webExceptionSend')}
        onConfirm={(note) => press(note)}
      />
    </section>
  )
}
