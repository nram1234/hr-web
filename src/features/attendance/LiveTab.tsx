import { useTranslation } from 'react-i18next'
import { Card } from '@/components/PageHeader'
import { MapCard } from '@/components/MapCard'
import { ChannelBadge, Dot, type Tone } from '@/components/StatusChip'
import { QueryState } from '@/components/States'
import { pick } from '@/features/session/useMe'
import { formatNumber, formatTime, formatTimeParts } from '@/lib/format'
import { rejectReasonKey } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { eventTone, mapPoints, POINT_VAR, useLiveBoard, type LiveBoard, type LiveEvent, type SiteRow } from './api'

const METHOD_KEY: Record<string, string> = {
  gps: 'webMethodGps',
  wifi: 'webMethodWifi',
  qr: 'webMethodQr',
  manual: 'webMethodManual',
}
const LEGEND: [Tone, string][] = [
  ['ok', 'statusOnTime'],
  ['late', 'statusLate'],
  ['absent', 'attendanceLegendOutRejected'],
  ['remote', 'statusRemote'],
]

export function LiveTab({
  today,
  timeZone,
  sites,
  siteId,
}: {
  today: string
  timeZone: string
  sites: SiteRow[]
  siteId: string | null
}) {
  const board = useLiveBoard(today)
  return (
    <QueryState query={board}>
      {(b) => (
        <div className="flex flex-wrap gap-5">
          <MapSection board={b} sites={sites} siteId={siteId} timeZone={timeZone} />
          <Feed board={b} sites={sites} timeZone={timeZone} />
        </div>
      )}
    </QueryState>
  )
}

function MapSection({
  board,
  sites,
  siteId,
  timeZone,
}: {
  board: LiveBoard
  sites: SiteRow[]
  siteId: string | null
  timeZone: string
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  // No site in the URL → the first branch (like the design: one office and its circle); 'all' → every site.
  const fallback = sites.find((s) => s.kind === 'branch') ?? sites[0]
  const shown = siteId === 'all' ? sites : sites.filter((s) => s.id === (siteId ?? fallback?.id))
  const focus = siteId === 'all' ? null : (shown[0]?.id ?? null)
  const one = shown.length === 1 ? shown[0]! : null
  const points = mapPoints(board)
    .filter(({ event }) => !focus || event.site_id === focus)
    .map(({ event, point }) => {
      const tone = eventTone(event, board.dayStatus.get(event.employee_id))
      const who = board.people.get(event.employee_id)
      return {
        id: event.id,
        lat: point.lat,
        lng: point.lng,
        tone: POINT_VAR[tone.tone],
        label: `${pick(lang, who?.full_name_ar, who?.full_name_en)} · ${formatTime(event.server_time, lang, timeZone)} · ${t(tone.key)}`,
      }
    })
  return (
    <Card
      className="min-w-0 flex-[2_1_560px] p-4"
      title={
        one ? t('attendanceCircleLabel', { site: pick(lang, one.name_ar, one.name_en), r: one.radius_m }) : undefined
      }
    >
      <MapCard
        label={t('attendanceMapA11y')}
        className="rounded-control h-[520px]"
        zoom={17}
        circles={shown.map((s) => ({
          id: s.id,
          lat: s.lat,
          lng: s.lng,
          radius: s.radius_m,
          label: t('attendanceCircleLabel', { site: pick(lang, s.name_ar, s.name_en), r: s.radius_m }),
        }))}
        points={points}
      />
      <ul className="text-tx2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs" aria-label={t('webMapLegend')}>
        {LEGEND.map(([tone, key]) => (
          <li key={key} className="flex items-center gap-1.5">
            <Dot tone={tone} />
            {t(key)}
          </li>
        ))}
      </ul>
      <p className="text-tx2 m-0 text-xs">{t('attendanceMapPrivacy')}</p>
    </Card>
  )
}

/** Navy "آخر التسجيلات" feed (hero surface: navy in both themes). */
function Feed({ board, sites, timeZone }: { board: LiveBoard; sites: SiteRow[]; timeZone: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const siteName = new Map(sites.map((s) => [s.id, pick(lang, s.name_ar, s.name_en)]))
  const detail = (e: LiveEvent) => {
    const site = (e.site_id && siteName.get(e.site_id)) || '—'
    const distance = t('commonMetersShort', { n: formatNumber(Math.round(e.distance_m ?? 0), lang) })
    const out = e.kind === 'out' ? `${t('webFeedOut')} · ` : ''
    if (e.is_mock) return t('attendanceFeedMock')
    if (e.result === 'pending_exception') return `${out}${site} · ${distance} · ${t('attendanceFeedPendingManager')}`
    if (e.result === 'rejected') return `${out}${site} · ${t(rejectReasonKey(e.reject_reason ?? ''))}`
    if (e.uploaded_late)
      return `${out}${site} · ${t('attendanceFeedOffline', {
        captured: formatTime(e.captured_offline_at ?? e.server_time, lang, timeZone),
        uploaded: formatTime(e.server_time, lang, timeZone),
      })}`
    if (e.site_id == null) return `${out}${t('attendanceFeedHome')}`
    return `${out}${site} · ${distance} · ${t(METHOD_KEY[e.method] ?? 'webMethodGps')}`
  }
  return (
    <section
      aria-labelledby="feed-title"
      className="rounded-card bg-navy text-on-sidebar flex max-h-[640px] min-w-0 flex-[1_1_340px] flex-col px-5 py-4.5"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <h2 id="feed-title" className="text-[17px] font-semibold">
          {t('attendanceFeed')}
        </h2>
        <span className="text-mint flex items-center gap-1.5 text-xs">
          <span aria-hidden className="bg-mint size-2 rounded-full" />
          {t('attendanceFeedLive')}
        </span>
      </div>
      {board.events.length === 0 ? (
        <p className="text-sidebar-muted py-6 text-center text-sm">{t('attendanceFeedEmpty')}</p>
      ) : (
        <>
          <div
            aria-hidden
            className="text-sidebar-muted border-sidebar-divider grid grid-cols-[52px_minmax(0,1fr)_auto] gap-x-3 border-b pb-1.5 text-[11px]"
          >
            <span>{t('webFeedColTime')}</span>
            <span>{t('webFeedColWho')}</span>
            <span>{t('webFeedColStatus')}</span>
          </div>
          <ul className="-me-2 overflow-y-auto pe-2" aria-live="polite">
            {board.events.slice(0, 50).map((e) => {
              const tone = eventTone(e, board.dayStatus.get(e.employee_id))
              const who = board.people.get(e.employee_id)
              return (
                <li
                  key={e.id}
                  className="border-sidebar-divider grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b py-2.5"
                >
                  <FeedTime value={e.captured_offline_at ?? e.server_time} timeZone={timeZone} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <b className="truncate text-sm font-semibold">
                        {pick(lang, who?.full_name_ar, who?.full_name_en) || '—'}
                      </b>
                      <FeedChannel channel={e.channel} />
                    </span>
                    <span className="text-sidebar-soft text-xs">{detail(e)}</span>
                  </span>
                  <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', tone.feed)}>
                    <span aria-hidden className="size-2 rounded-full bg-current" />
                    {t(tone.key)}
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

/** "ويب" badge on the navy feed: same component, light outline for the dark surface. */
function FeedChannel({ channel }: { channel: string }) {
  if (channel !== 'web') return null
  return (
    <span className="[&>span]:border-sidebar-soft [&>span]:text-on-sidebar">
      <ChannelBadge channel={channel} />
    </span>
  )
}

/** Coral time on the navy feed: digits large, the period word small. */
function FeedTime({ value, timeZone }: { value: string; timeZone: string }) {
  const { lang } = usePreferences()
  const { time, period } = formatTimeParts(value, lang, timeZone)
  return (
    <span className="flex flex-col leading-tight">
      <span className="num text-coral text-[15px] font-bold">{time}</span>
      <span className="text-sidebar-muted text-[11px]">{period}</span>
    </span>
  )
}
