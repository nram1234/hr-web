import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet } from 'lucide-react'
import { Modal } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/Alert'
import { toast } from '@/components/Toast'
import { supabase } from '@/lib/supabase'
import { useSession } from '@/features/auth/AuthProvider'
import { qk } from '@/lib/queryClient'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { InviteUnavailable, inviteEmployees } from '../form'
import {
  IMPORT_COLUMNS,
  MAX_ROWS,
  parseImportFile,
  templateBlob,
  UnreadableFile,
  type ImportRow,
  type ParsedImport,
} from './parser'

interface DryRun {
  ok: boolean
  total: number
  valid: number
  errors: { row: number; field: string; code: string; value: string | null }[]
}
const ERR_KEY: Record<string, string> = {
  required: 'importErrRequired',
  email_or_phone_required: 'importErrEmailOrPhone',
  invalid: 'importErrInvalid',
  duplicate: 'importErrDuplicate',
  not_found: 'importErrNotFound',
  too_long: 'employeesTooLong',
  out_of_range: 'employeesDateRange',
  self_manager: 'importErrSelfManager',
  manager_cycle: 'errManagerCycle',
}

async function runImport(rows: ImportRow[], dryRun: boolean) {
  const { data, error } = await supabase.rpc('import_employees', { p_rows: rows as never, p_dry_run: dryRun })
  if (error) throw error
  return data as unknown
}

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const s = useSession()
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<(ParsedImport & { name: string }) | null>(null)
  const [dry, setDry] = useState<DryRun | null>(null)
  const [inserted, setInserted] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const header = (k: string) => {
    const c = IMPORT_COLUMNS.find(([key]) => key === k)
    return c ? (lang === 'ar' ? c[1] : c[2]) : k
  }

  const check = useMutation({
    mutationFn: async (file: File) => {
      const p = await parseImportFile(file)
      setParsed({ ...p, name: file.name })
      if (p.rows.length === 0) throw new Error('empty')
      if (p.rows.length > MAX_ROWS) throw new Error('too_many')
      return (await runImport(p.rows, true)) as DryRun
    },
    onMutate: () => {
      setDry(null)
      setError(null)
    },
    onSuccess: setDry,
    onError: (e) =>
      setError(
        e instanceof Error && e.message === 'empty'
          ? t('commonEmpty')
          : e instanceof Error && e.message === 'too_many'
            ? t('webImportTooMany', { n: MAX_ROWS })
            : e instanceof UnreadableFile
              ? t('webImportUnreadable')
              : t(toAppError(e).key),
      ),
  })
  const commit = useMutation({
    mutationFn: async () => {
      const r = (await runImport(parsed!.rows, false)) as { inserted: { employee_id: string }[] }
      return r.inserted.map((i) => i.employee_id)
    },
    onSuccess: (ids) => {
      setInserted(ids)
      toast.success(t('importDone', { n: ids.length }))
      void qc.invalidateQueries({ queryKey: qk(s.tenantId ?? '') })
    },
    onError: (e) => setError(t(toAppError(e).key)),
  })
  const invite = useMutation({
    mutationFn: () => inviteEmployees(inserted!),
    onSuccess: (r) => {
      toast.success(t('employeesInviteSent', { n: r.invited }))
      onClose()
    },
    onError: (e) => setError(e instanceof InviteUnavailable ? t('employeesInviteUnavailable') : t(toAppError(e).key)),
  })

  const downloadTemplate = async () => {
    const url = URL.createObjectURL(await templateBlob(lang))
    const a = document.createElement('a')
    a.href = url
    a.download = lang === 'ar' ? 'قالب-الموظفين.xlsx' : 'employees-template.xlsx'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('importTitle')} wide>
      <div className="flex flex-col gap-5">
        <ol className="flex flex-col gap-4">
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm">
              <b className="num me-2">1</b>
              {t('importStep1')}
            </span>
            <Button variant="outline" size="sm" onClick={() => void downloadTemplate()}>
              <Download className="size-4" aria-hidden /> {t('importDownloadTemplate')}
            </Button>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm">
              <b className="num me-2">2</b>
              {t('importStep2')}
              {parsed && (
                <span className="text-tx2 ms-2" dir="auto">
                  · {parsed.name} · {t('importRows', { n: formatNumber(parsed.rows.length, lang) })}
                </span>
              )}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              aria-label={t('importPickFile')}
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) check.mutate(f)
              }}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={check.isPending || commit.isPending || !!inserted}
              onClick={() => fileRef.current?.click()}
            >
              <FileSpreadsheet className="size-4" aria-hidden /> {t('importPickFile')}
            </Button>
          </li>
        </ol>

        {parsed && parsed.unknownHeaders.length > 0 && (
          <Alert kind="info">{t('webImportUnknownHeaders', { list: parsed.unknownHeaders.join('، ') })}</Alert>
        )}
        {error && <Alert kind={invite.isError ? 'info' : 'error'}>{error}</Alert>}
        {check.isPending && <p className="text-tx2 text-sm">{t('commonLoading')}</p>}

        {dry && !inserted && (
          <section aria-labelledby="import-review" className="flex flex-col gap-3">
            <h3 id="import-review" className="text-sm font-semibold">
              <b className="num me-2">3</b>
              {t('importStep3')} · {t('importValid', { n: formatNumber(dry.valid, lang) })} ·{' '}
              {t('importErrors', { n: formatNumber(dry.errors.length, lang) })}
            </h3>
            {dry.errors.length > 0 ? (
              <>
                <div className="border-bd rounded-control max-h-72 overflow-auto border">
                  <table className="w-full text-sm">
                    <caption className="sr-only">{t('importErrors', { n: dry.errors.length })}</caption>
                    <thead className="bg-sunken/60 text-tx2 text-[13px]">
                      <tr>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {t('webImportColRow')}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {t('webImportColField')}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {t('webImportColProblem')}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {t('webImportColValue')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dry.errors.map((e, i) => (
                        <tr key={i} className="border-bd border-t">
                          <td className="num px-3 py-2">{e.row + 1}</td>
                          <td className="px-3 py-2">{header(e.field)}</td>
                          <td className="text-absent-tx px-3 py-2">{t(ERR_KEY[e.code] ?? 'importErrInvalid')}</td>
                          <td className="text-tx2 px-3 py-2" dir="auto">
                            {e.value ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-tx2 text-[13px]">{t('importFixErrors')}</p>
              </>
            ) : (
              <div className="flex justify-end">
                <Button onClick={() => commit.mutate()} disabled={commit.isPending}>
                  {t('importCommit', { n: formatNumber(dry.valid, lang) })}
                </Button>
              </div>
            )}
          </section>
        )}

        {inserted && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Alert kind="success" className="flex-1">
              {t('importDone', { n: formatNumber(inserted.length, lang) })}
            </Alert>
            <Button onClick={() => invite.mutate()} disabled={invite.isPending || inserted.length === 0}>
              {t('importSendInvites')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
