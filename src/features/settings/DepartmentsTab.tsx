import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ColumnDef } from '@tanstack/react-table'
import { Card } from '@/components/PageHeader'
import { Modal } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { StatusChip } from '@/components/StatusChip'
import { SwitchRow } from '@/components/Switch'
import { Alert } from '@/components/Alert'
import { EmptyState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pick } from '@/features/session/useMe'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import {
  departmentErrors,
  newDepartment,
  useDepartmentsAdmin,
  useSaveDepartment,
  type DepartmentDraft,
} from './departments'

/** الأقسام — add / rename / deactivate (no delete), minimum staff present for the leave conflict check. */
export function DepartmentsTab({ readOnly }: { readOnly: boolean }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const q = useDepartmentsAdmin()
  const [editing, setEditing] = useState<DepartmentDraft | null>(null)

  const columns: ColumnDef<DepartmentDraft, unknown>[] = [
    {
      id: 'name',
      header: t('webDeptName'),
      cell: ({ row: { original: d } }) => (
        <div className="flex flex-col">
          <b className="font-semibold">{pick(lang, d.name_ar, d.name_en)}</b>
          {lang === 'ar' && d.name_en && (
            <span className="text-tx3 text-xs" dir="ltr">
              {d.name_en}
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'employees',
      header: t('saColEmployees'),
      cell: ({ row: { original: d } }) => <span className="num">{formatNumber(d.employees ?? 0, lang)}</span>,
    },
    {
      id: 'min',
      header: t('webDeptMinPresence'),
      cell: ({ row: { original: d } }) =>
        d.min_presence === null ? (
          <span className="text-tx3">{t('webDeptNoMin')}</span>
        ) : (
          <span className="num">{formatNumber(d.min_presence, lang)}</span>
        ),
    },
    {
      id: 'active',
      header: t('webStatus'),
      cell: ({ row: { original: d } }) => <StatusChip status={d.active ? 'active' : 'inactive'} size="sm" />,
    },
    ...(readOnly
      ? []
      : [
          {
            id: 'edit',
            header: () => <span className="sr-only">{t('commonEdit')}</span>,
            cell: ({ row: { original: d } }) => (
              <Button
                size="sm"
                variant="outline"
                aria-label={`${t('commonEdit')} — ${pick(lang, d.name_ar, d.name_en)}`}
                onClick={() => setEditing(d)}
              >
                {t('commonEdit')}
              </Button>
            ),
          } satisfies ColumnDef<DepartmentDraft, unknown>,
        ]),
  ]

  return (
    <Card
      title={t('webSettingsTabDepartments')}
      actions={
        readOnly ? undefined : (
          <Button size="sm" onClick={() => setEditing(newDepartment())}>
            {t('webDeptAdd')}
          </Button>
        )
      }
    >
      <p className="text-tx2 -mt-1 text-sm">{t('webDeptIntro')}</p>
      <DataTable
        caption={t('webSettingsTabDepartments')}
        columns={columns}
        data={q.data ?? []}
        rowId={(r) => r.id ?? 'new'}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        empty={<EmptyState title={t('webDeptEmpty')} />}
      />
      {editing && <DepartmentDialog dept={editing} all={q.data ?? []} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function DepartmentDialog({
  dept,
  all,
  onClose,
}: {
  dept: DepartmentDraft
  all: DepartmentDraft[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const save = useSaveDepartment()
  const [d, setD] = useState(dept)
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (p: Partial<DepartmentDraft>) => setD((x) => ({ ...x, ...p }))
  const errors = departmentErrors(d, all)
  const show = (k: keyof typeof errors) => (tried && errors[k] ? t(errors[k]!) : undefined)
  const deactivatingWithStaff = dept.active && !d.active && (dept.employees ?? 0) > 0

  const submit = async () => {
    setTried(true)
    if (Object.keys(errors).length) return
    try {
      await save.mutateAsync(d)
      toast.success(t('settingsSaved'))
      onClose()
    } catch (e) {
      setError(t(toAppError(e).key))
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t(d.id ? 'webDeptEdit' : 'webDeptAdd')}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {error && <Alert>{error}</Alert>}
        <Field label={t('webDeptNameAr')} error={show('name_ar')}>
          <Input value={d.name_ar} onChange={(e) => set({ name_ar: e.target.value })} />
        </Field>
        <Field label={`${t('webDeptNameEn')} (${t('commonOptional')})`}>
          <Input dir="ltr" value={d.name_en ?? ''} onChange={(e) => set({ name_en: e.target.value })} />
        </Field>
        <Field
          label={`${t('webDeptMinPresence')} (${t('commonOptional')})`}
          error={show('min')}
          hint={t('webDeptMinHint')}
        >
          <Input
            type="number"
            min={0}
            inputMode="numeric"
            dir="ltr"
            value={d.min_presence ?? ''}
            onChange={(e) => set({ min_presence: e.target.value.trim() === '' ? null : Number(e.target.value) })}
          />
        </Field>
        {d.id && <SwitchRow label={t('webDeptActive')} checked={d.active} onChange={(v) => set({ active: v })} />}
        {deactivatingWithStaff && (
          <Alert kind="warning">{t('webDeptDeactivateWarn', { n: formatNumber(dept.employees ?? 0, lang) })}</Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('commonCancel')}
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {t('commonSave')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
