import { useState, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export type NoteMode = 'none' | 'optional' | 'required'

/** Confirmation with an optional or required note (approve / reject / reset device …). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  danger,
  note = 'none',
  noteLabel,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  body?: ReactNode
  confirmLabel?: string
  danger?: boolean
  note?: NoteMode
  noteLabel?: string
  onConfirm: (note: string) => Promise<unknown> | unknown
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const blocked = note === 'required' && !text.trim()

  const submit = async () => {
    if (blocked) return
    setBusy(true)
    try {
      await onConfirm(text.trim())
      setText('')
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-overlay/50 fixed inset-0 z-50" />
        <Dialog.Content className="rounded-card-lg bg-surface fixed inset-x-4 top-[15vh] z-50 mx-auto flex max-w-md flex-col gap-4 p-6 shadow-xl">
          <Dialog.Title className="font-display text-xl font-semibold">{title}</Dialog.Title>
          {body ? (
            <Dialog.Description asChild>
              <div className="text-tx2 text-sm leading-relaxed">{body}</div>
            </Dialog.Description>
          ) : (
            <Dialog.Description className="sr-only">{title}</Dialog.Description>
          )}
          {note !== 'none' && (
            <label className="text-tx2 flex flex-col gap-1.5 text-[13px] font-medium">
              {noteLabel ?? t('commonNote')} {note === 'optional' ? `(${t('commonOptional')})` : ''}
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                aria-required={note === 'required'}
                className="rounded-control border-bd bg-surface text-tx focus-visible:border-brand focus-visible:outline-brand border p-3 text-sm focus-visible:outline-2"
              />
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="outline">{t('commonCancel')}</Button>
            </Dialog.Close>
            <Button variant={danger ? 'danger' : 'primary'} disabled={blocked || busy} onClick={() => void submit()}>
              {confirmLabel ?? t('commonConfirm')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Generic side/center dialog shell. */
export function Modal({
  open,
  onOpenChange,
  title,
  children,
  wide,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-overlay/50 fixed inset-0 z-50" />
        <Dialog.Content
          className={`rounded-card-lg bg-surface fixed inset-x-4 top-[6vh] z-50 mx-auto flex max-h-[88vh] flex-col gap-4 overflow-y-auto p-6 shadow-xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
        >
          <Dialog.Title className="font-display text-xl font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
