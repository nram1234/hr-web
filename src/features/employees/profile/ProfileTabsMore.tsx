import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/PageHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { QueryState } from '@/components/States'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/Toast'
import { formatDateShort, formatNumber } from '@/lib/format'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import type { Device } from './api'
import type { EXTRA_TABS } from './tabs'
import { changedFields, useAudit, useDecideDevice, useEvaluations, useProjects, useResetDevice } from './moreApi'

export function ExtraTab({ tab, employeeId }: { tab: (typeof EXTRA_TABS)[number]; employeeId: string }) {
  if (tab === 'projects') return <ProjectsTab id={employeeId} />
  if (tab === 'evaluations') return <EvaluationsTab id={employeeId} />
  return <AuditTab id={employeeId} />
}

function ProjectsTab({ id }: { id: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useProjects(id)
  return (
    <Card title={t('profileTabProjects')}>
      <QueryState query={q} isEmpty={(d) => d.length === 0}>
        {(rows) => (
          <ul className="divide-bd flex flex-col divide-y">
            {rows.map((a) => (
              <li key={a.project_id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="flex flex-col gap-0.5">
                  <b className="font-semibold">{a.project?.name ?? '—'}</b>
                  <span className="text-tx2 text-[13px]">
                    {[
                      a.role,
                      a.joined_on &&
                        (a.left_on
                          ? `${formatDateShort(a.joined_on, lang)} – ${formatDateShort(a.left_on, lang)}`
                          : t('webSince', { date: formatDateShort(a.joined_on, lang) })),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="text-end">
                  <b className="num">
                    <span dir="auto">{t('commonHoursShort', { n: formatNumber(Math.round(a.minutes / 60), lang) })}</span>
                  </b>
                  <br />
                  <span className="text-tx2 text-xs">
                    {a.left_on || a.project?.status === 'completed' ? t('webProjectEnded') : t('profileProjectOngoing')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Card>
  )
}

function EvaluationsTab({ id }: { id: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useEvaluations(id)
  return (
    <Card title={t('profileTabEvaluations')}>
      <QueryState query={q} isEmpty={(d) => d.length === 0}>
        {(rows) => (
          <ul className="divide-bd flex flex-col divide-y">
            {rows.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="flex flex-col gap-0.5">
                  <b className="font-semibold">{r.cycle?.name ?? '—'}</b>
                  <span className="text-tx2 text-[13px]">
                    {r.breakdown
                      ? Object.entries(r.breakdown)
                          .map(([k, v]) => `${t(`webEvalGroup_${k}`)} ${formatNumber(Math.round(Number(v)), lang)}`)
                          .join(' · ')
                      : ''}
                    {r.published_at ? '' : ` · ${t('webEvalUnpublished')}`}
                  </span>
                  {r.manager_note && <span className="text-tx2 text-[13px]">«{r.manager_note}»</span>}
                </span>
                <b className="num font-display text-2xl">
                  {r.final_total != null ? formatNumber(Math.round(r.final_total), lang) : '—'}
                </b>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Card>
  )
}

function AuditTab({ id }: { id: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useAudit(id)
  return (
    <Card title={t('profileTabAudit')}>
      <QueryState query={q} isEmpty={(d) => d.length === 0}>
        {(rows) => (
          <ul className="divide-bd flex flex-col divide-y">
            {rows.map((a) => {
              const fields = changedFields(a)
              return (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-3 py-2.5 text-sm">
                  <span className="flex flex-col gap-0.5">
                    <b className="font-medium">
                      <code className="text-[13px]">{a.entity}</code> · {a.action}
                    </b>
                    {fields.length > 0 && (
                      <span className="text-tx2 text-xs" dir="ltr">
                        {fields.join(', ')}
                      </span>
                    )}
                  </span>
                  <span className="text-tx2 text-xs">{formatDateShort(a.at, lang)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </QueryState>
    </Card>
  )
}

/** Reset the device binding, or decide a pending device change (confirm; both audited server-side). */
export function DeviceActions({
  employeeId,
  device,
  pending,
}: {
  employeeId: string
  device: Device | null
  pending: Device | null
}) {
  const { t } = useTranslation()
  const reset = useResetDevice()
  const decide = useDecideDevice()
  const [open, setOpen] = useState<'reset' | 'approve' | 'reject' | null>(null)
  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn()
      toast.success(done)
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
    setOpen(null)
  }
  return (
    <>
      {pending && (
        <>
          <Button onClick={() => setOpen('approve')}>{t('profileApproveDevice')}</Button>
          <Button variant="outline" onClick={() => setOpen('reject')}>
            {t('webRejectDevice')}
          </Button>
        </>
      )}
      {device && (
        <Button variant="outline" onClick={() => setOpen('reset')}>
          {t('profileResetDevice')}
        </Button>
      )}
      <ConfirmDialog
        open={open === 'reset'}
        onOpenChange={(o) => !o && setOpen(null)}
        title={t('profileResetDevice')}
        body={t('profileResetDeviceConfirm')}
        danger
        onConfirm={() => run(() => reset.mutateAsync(employeeId), t('profileResetDeviceDone'))}
      />
      <ConfirmDialog
        open={open === 'approve' || open === 'reject'}
        onOpenChange={(o) => !o && setOpen(null)}
        title={t(open === 'reject' ? 'webRejectDevice' : 'profileApproveDevice')}
        body={pending ? [pending.model, pending.os_version].filter(Boolean).join(' · ') : undefined}
        note={open === 'reject' ? 'required' : 'optional'}
        danger={open === 'reject'}
        onConfirm={(note) =>
          run(
            () => decide.mutateAsync({ device: pending!.id, approve: open === 'approve', note }),
            t(open === 'approve' ? 'webDeviceApproved' : 'webDeviceRejected'),
          )
        }
      />
    </>
  )
}
