import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Bell, CalendarDays, Clock, Smartphone, Star, TriangleAlert, type LucideIcon } from 'lucide-react'
import { PageHeader, Card } from '@/components/PageHeader'
import { QueryState, EmptyState } from '@/components/States'
import { Button } from '@/components/ui/button'
import { TimeText } from '@/components/TimeText'
import { useMe, pick } from '@/features/session/useMe'
import { formatDateShort, localDateKey } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { groupOf, useMarkRead, useNotifications, webRoute, type Group, type Notification } from './api'

const ICON: Record<string, LucideIcon> = {
  missing_checkout: Clock,
  late: Clock,
  absent: TriangleAlert,
  exception: TriangleAlert,
  leave: CalendarDays,
  leave_decided: CalendarDays,
  evaluation: Star,
  device: Smartphone,
}
const iconFor = (type: string) => ICON[type] ?? ICON[type.split('_')[0]!] ?? Bell
const GROUPS: { g: Group; key: string }[] = [
  { g: 'today', key: 'webNotifToday' },
  { g: 'week', key: 'webNotifThisWeek' },
  { g: 'older', key: 'webNotifOlder' },
]

export default function NotificationsPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const navigate = useNavigate()
  const tz = useMe().data?.tenant?.timezone ?? 'Africa/Cairo'
  const today = localDateKey(new Date(), tz)
  const q = useNotifications()
  const mark = useMarkRead()
  const unread = q.data?.filter((n) => !n.read_at).length ?? 0

  const open = (n: Notification) => {
    if (!n.read_at) mark.mutate([n.id])
    const to = webRoute(n)
    if (to) void navigate(to)
  }

  return (
    <>
      <PageHeader
        title={t('webNavNotifications')}
        actions={
          <Button variant="outline" disabled={unread === 0 || mark.isPending} onClick={() => mark.mutate('all')}>
            {t('webNotifReadAll')}
          </Button>
        }
      />
      <QueryState query={q}>
        {(items) =>
          items.length === 0 ? (
            <Card>
              <EmptyState title={t('webNotifEmpty')} />
            </Card>
          ) : (
            <div className="flex max-w-3xl flex-col gap-5">
              {GROUPS.map(({ g, key }) => {
                const list = items.filter((n) => groupOf(n.created_at, today, tz) === g)
                if (list.length === 0) return null
                return (
                  <section key={g} aria-labelledby={`ng-${g}`} className="flex flex-col gap-2">
                    <h2 id={`ng-${g}`} className="text-tx2 text-sm font-semibold">
                      {t(key)}
                    </h2>
                    <ul className="rounded-card-lg border-bd bg-surface divide-bd flex flex-col divide-y overflow-hidden border">
                      {list.map((n) => {
                        const Icon = iconFor(n.type)
                        const body = pick(lang, n.body_ar ?? '', n.body_en)
                        return (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => open(n)}
                              className={cn(
                                'hover:bg-sunken focus-visible:outline-brand flex w-full items-start gap-3 px-4 py-3.5 text-start focus-visible:outline-2 focus-visible:-outline-offset-2',
                                !n.read_at && 'bg-tint/40',
                              )}
                            >
                              <span className="bg-sunken text-brand grid size-9 shrink-0 place-items-center rounded-full">
                                <Icon className="size-4.5" aria-hidden />
                              </span>
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <b className="text-sm font-semibold">{pick(lang, n.title_ar, n.title_en)}</b>
                                {body && <span className="text-tx2 text-[13px]">{body}</span>}
                                <span className="text-tx3 text-xs">
                                  {g === 'today' ? (
                                    <TimeText value={n.created_at} timeZone={tz} />
                                  ) : (
                                    formatDateShort(n.created_at, lang, tz)
                                  )}
                                </span>
                              </span>
                              {!n.read_at ? (
                                <span
                                  className="bg-coral mt-1.5 size-2.5 shrink-0 rounded-full"
                                  role="img"
                                  aria-label={t('webNotifUnread')}
                                />
                              ) : (
                                <span className="sr-only">{t('webNotifRead')}</span>
                              )}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })}
            </div>
          )
        }
      </QueryState>
    </>
  )
}
