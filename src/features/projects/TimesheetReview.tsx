import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/PageHeader'
import { ConfirmDialog, Modal } from '@/components/ConfirmDialog'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { useDirectory } from '@/features/org/useDirectory'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatDateShort, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { useDecideTimesheets, useTimesheetQueue } from './api'
import { groupQueue, hours, type QueueGroup } from './logic'

/** "تايم شيت للمراجعة" — submitted weeks the caller may review (HR, PM of the project, direct manager). */
export function TimesheetReviewCard({ readOnly = false, limit = 6 }: { readOnly?: boolean; limit?: number }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const queue = useTimesheetQueue()
  const dir = useDirectory()
  const [open, setOpen] = useState<QueueGroup | null>(null)
  const [showAll, setShowAll] = useState(false)
  const groups = queue.data ? groupQueue(queue.data) : []
  const shown = showAll ? groups : groups.slice(0, limit)

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {t('prjReviewTitle')}
          {queue.data && (
            <span className="rounded-pill bg-tint text-brand num px-2.5 py-0.5 text-[13px] font-semibold">
              {formatNumber(groups.length, lang)}
            </span>
          )}
        </span>
      }
    >
      {queue.isPending ? (
        <LoadingBlock rows={3} />
      ) : queue.error ? (
        <ErrorState error={queue.error} onRetry={() => void queue.refetch()} />
      ) : groups.length === 0 ? (
        <EmptyState title={t('prjReviewEmpty')} />
      ) : (
        <ul className="divide-bd flex flex-col divide-y">
          {shown.map((g) => {
            const p = dir.data?.byId.get(g.employee_id)
            return (
              <li key={g.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 flex-col">
                  <b className="truncate text-sm font-semibold">
                    {pick(lang, p?.full_name_ar, p?.full_name_en) || '—'}
                  </b>
                  <span className="text-tx2 text-xs">
                    {t('prjReviewWeek', {
                      date: formatDateShort(g.week, lang),
                      hours: formatNumber(hours(g.minutes), lang),
                    })}
                  </span>
                </div>
                <Button variant="outline" size="sm" onClick={() => setOpen(g)}>
                  {readOnly ? t('commonView') : t('prjReview')}
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {groups.length > limit && (
        <Button variant="link" size="sm" className="self-start px-0" onClick={() => setShowAll((v) => !v)}>
          {showAll ? t('prjShowLess') : t('prjShowAll', { n: formatNumber(groups.length, lang) })}
        </Button>
      )}
      {open && (
        <ReviewDialog
          group={open}
          readOnly={readOnly}
          name={pick(
            lang,
            dir.data?.byId.get(open.employee_id)?.full_name_ar,
            dir.data?.byId.get(open.employee_id)?.full_name_en,
          )}
          onClose={() => setOpen(null)}
        />
      )}
    </Card>
  )
}

function ReviewDialog({
  group,
  name,
  readOnly,
  onClose,
}: {
  group: QueueGroup
  name: string
  readOnly: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const decide = useDecideTimesheets()
  const [selected, setSelected] = useState<Set<string>>(() => new Set(group.entries.map((e) => e.id)))
  const [rejecting, setRejecting] = useState(false)
  const ids = [...selected]
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const run = async (approve: boolean, note?: string) => {
    try {
      const r = await decide.mutateAsync({ ids, approve, note })
      if (r.decided.length) toast.success(t(approve ? 'prjApprovedN' : 'prjRejectedN', { n: r.decided.length }))
      if (r.skipped.length) toast.error(t('prjSkippedN', { n: r.skipped.length }))
      onClose()
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }

  return (
    <Modal open onOpenChange={(v) => !v && onClose()} title={t('prjReviewDialogTitle', { name })} wide>
      <p className="text-tx2 text-sm">
        {t('prjReviewWeek', {
          date: formatDateShort(group.week, lang),
          hours: formatNumber(hours(group.minutes), lang),
        })}
      </p>
      <table className="w-full text-sm">
        <thead className="text-tx2 text-start text-xs">
          <tr>
            {!readOnly && <th className="w-8" />}
            <th className="py-2 text-start font-medium">{t('prjColDate')}</th>
            <th className="py-2 text-start font-medium">{t('prjColProject')}</th>
            <th className="py-2 text-start font-medium">{t('prjColHours')}</th>
            <th className="py-2 text-start font-medium">{t('prjColNote')}</th>
          </tr>
        </thead>
        <tbody className="divide-bd divide-y">
          {group.entries.map((e) => (
            <tr key={e.id}>
              {!readOnly && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${formatDateShort(e.work_date, lang)} · ${e.project_name}`}
                    checked={selected.has(e.id)}
                    onChange={() => toggle(e.id)}
                    className="accent-brand size-4"
                  />
                </td>
              )}
              <td className="py-2">{formatDateShort(e.work_date, lang)}</td>
              <td className="py-2">{e.project_name}</td>
              <td className="num py-2">{formatNumber(hours(e.minutes), lang)}</td>
              <td className="text-tx2 py-2">{e.note ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('commonClose')}
        </Button>
        {!readOnly && (
          <>
            <Button variant="outline" disabled={!ids.length || decide.isPending} onClick={() => setRejecting(true)}>
              {t('prjRejectSelected')}
            </Button>
            <Button disabled={!ids.length || decide.isPending} onClick={() => void run(true)}>
              {t('prjApproveSelected', { n: ids.length })}
            </Button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={t('prjRejectTitle')}
        body={t('prjRejectBody')}
        confirmLabel={t('prjRejectSelected')}
        danger
        note="required"
        onConfirm={(note) => run(false, note)}
      />
    </Modal>
  )
}
