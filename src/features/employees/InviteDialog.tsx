import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/Alert'
import { QueryState, EmptyState } from '@/components/States'
import { toast } from '@/components/Toast'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { usePreferences } from '@/lib/preferences'
import { InviteUnavailable, inviteEmployees, useInvitable } from './form'

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useInvitable(true)
  const [picked, setPicked] = useState<string[] | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ids = picked ?? q.data?.map((e) => e.id) ?? []

  const send = async () => {
    setSending(true)
    setError(null)
    try {
      const r = await inviteEmployees(ids)
      toast.success(t('employeesInviteSent', { n: r.invited }))
      onClose()
    } catch (e) {
      setError(e instanceof InviteUnavailable ? t('employeesInviteUnavailable') : t(toAppError(e).key))
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('employeesInvite')}>
      <div className="flex flex-col gap-4">
        {error && <Alert kind="info">{error}</Alert>}
        <QueryState query={q} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('webEmpNobodyToInvite')} />}>
          {(rows) => (
            <ul className="border-bd divide-bd rounded-control max-h-80 divide-y overflow-y-auto border">
              {rows.map((e) => (
                <li key={e.id}>
                  <label
                    htmlFor={`inv-${e.id}`}
                    aria-label={pick(lang, e.full_name_ar, e.full_name_en)}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm"
                  >
                    <input
                      id={`inv-${e.id}`}
                      type="checkbox"
                      className="accent-brand size-4"
                      checked={ids.includes(e.id)}
                      onChange={(ev) => setPicked(ev.target.checked ? [...ids, e.id] : ids.filter((x) => x !== e.id))}
                    />
                    <span className="flex flex-col">
                      <b className="font-semibold">{pick(lang, e.full_name_ar, e.full_name_en)}</b>
                      <span className="text-tx2 text-xs" dir="ltr">
                        {e.email ?? e.phone}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button onClick={() => void send()} disabled={ids.length === 0 || sending}>
            {t('webEmpSendInvites', { n: ids.length })}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
