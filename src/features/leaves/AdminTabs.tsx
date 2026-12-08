import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ColumnDef } from '@tanstack/react-table'
import { Trash2 } from 'lucide-react'
import { Card } from '@/components/PageHeader'
import { ConfirmDialog, Modal } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { Select } from '@/components/Select'
import { EmptyState, QueryState } from '@/components/States'
import { toast } from '@/components/Toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSession } from '@/features/auth/AuthProvider'
import { pick } from '@/features/session/useMe'
import { isReadOnly } from '@/lib/auth'
import { toAppError } from '@/lib/errors'
import { formatDateLong, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import {
  useAdjustBalance,
  useBalances,
  useHolidayMutations,
  useHolidays,
  useLeaveTypes,
  type Balance,
  type Holiday,
} from './api'

export function BalancesTab({ thisYear }: { thisYear: number }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const readOnly = isReadOnly(useSession())
  const [year, setYear] = useState(thisYear)
  const [type, setType] = useState('')
  const [editing, setEditing] = useState<Balance | null>(null)
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(25)
  const q = useBalances(year)
  const types = useLeaveTypes()
  const typeName = useMemo(
    () => new Map((types.data ?? []).map((x) => [x.id, pick(lang, x.name_ar, x.name_en)])),
    [types.data, lang],
  )
  const n1 = (v: number | null) => (v == null ? '—' : formatNumber(v, lang, { maximumFractionDigits: 2 }))
  const name = (id: string) => {
    const p = q.data?.people.get(id)
    return pick(lang, p?.full_name_ar, p?.full_name_en) || '—'
  }
  const order = new Map((types.data ?? []).map((x, i) => [x.id, i]))
  const rows = (q.data?.rows ?? [])
    .filter((r) => !type || r.leave_type_id === type)
    .sort(
      (a, b) =>
        name(a.employee_id).localeCompare(name(b.employee_id), lang) ||
        (order.get(a.leave_type_id) ?? 99) - (order.get(b.leave_type_id) ?? 99),
    )
  const num = (k: keyof Balance, header: string): ColumnDef<Balance, unknown> => ({
    id: k,
    header,
    cell: ({ row }) => <span className="num">{n1(row.original[k] as number | null)}</span>,
  })
  const columns: ColumnDef<Balance, unknown>[] = [
    {
      id: 'employee',
      header: t('leavesColEmployee'),
      cell: ({ row }) => <b className="font-semibold whitespace-nowrap">{name(row.original.employee_id)}</b>,
    },
    {
      id: 'type',
      header: t('reportsColLeaveType'),
      cell: ({ row }) => typeName.get(row.original.leave_type_id) ?? '—',
    },
    num('entitled', t('leavesBalanceEntitled')),
    num('carried', t('leavesBalanceCarried')),
    num('adjusted', t('leavesBalanceAdjusted')),
    num('used', t('leavesBalanceUsed')),
    num('pending', t('leavesBalancePending')),
    {
      id: 'available',
      header: t('leavesBalanceAvailable'),
      cell: ({ row }) => <b className="num font-semibold">{n1(row.original.available)}</b>,
    },
    ...(readOnly
      ? []
      : [
          {
            id: 'actions',
            header: () => <span className="sr-only">{t('leavesAdjust')}</span>,
            cell: ({ row }) => (
              <Button
                size="sm"
                variant="outline"
                aria-label={`${t('leavesAdjust')} — ${name(row.original.employee_id)} · ${typeName.get(row.original.leave_type_id) ?? ''}`}
                onClick={() => setEditing(row.original)}
              >
                {t('leavesAdjust')}
              </Button>
            ),
          } satisfies ColumnDef<Balance, unknown>,
        ]),
  ]
  return (
    <Card
      title={t('leavesTabBalances')}
      actions={
        <span className="flex flex-wrap gap-2">
          <Select
            aria-label={t('reportsColLeaveType')}
            value={type}
            onChange={(e) => {
              setType(e.target.value)
              setPage(0)
            }}
          >
            <option value="">{t('commonAllTypes')}</option>
            {(types.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {pick(lang, x.name_ar, x.name_en)}
              </option>
            ))}
          </Select>
          <Select
            aria-label={t('leavesYear')}
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value))
              setPage(0)
            }}
          >
            {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </span>
      }
    >
      <DataTable
        caption={t('leavesTabBalances')}
        columns={columns}
        data={rows.slice(page * size, (page + 1) * size)}
        total={rows.length}
        page={page}
        pageSize={size}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setSize(n)
          setPage(0)
        }}
        rowId={(r) => r.id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
      />
      {editing && (
        <AdjustDialog
          balance={editing}
          title={`${name(editing.employee_id)} · ${typeName.get(editing.leave_type_id) ?? ''}`}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  )
}

function AdjustDialog({ balance, title, onClose }: { balance: Balance; title: string; onClose: () => void }) {
  const { t } = useTranslation()
  const adjust = useAdjustBalance()
  const [value, setValue] = useState(String(balance.adjusted))
  const parsed = Number(value)
  const invalid = value.trim() === '' || !Number.isFinite(parsed) || Math.abs(parsed) > 365 || (parsed * 2) % 1 !== 0
  const save = async () => {
    if (invalid) return
    try {
      await adjust.mutateAsync({ id: balance.id, adjusted: parsed })
      toast.success(t('commonSaved'))
      onClose()
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t('leavesAdjust')}>
      <p className="text-tx2 text-sm">{title}</p>
      <Field
        label={t('leavesBalanceAdjusted')}
        hint={t('leavesAdjustHint')}
        error={invalid ? t('webAdjustInvalid') : undefined}
      >
        <Input type="number" step="0.5" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          {t('commonCancel')}
        </Button>
        <Button disabled={invalid || adjust.isPending} onClick={() => void save()}>
          {t('commonSave')}
        </Button>
      </div>
    </Modal>
  )
}

export function HolidaysTab({ today }: { today: string }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const readOnly = isReadOnly(useSession())
  const q = useHolidays()
  const { add, remove } = useHolidayMutations()
  const [date, setDate] = useState('')
  const [nameAr, setNameAr] = useState('')
  const [nameEn, setNameEn] = useState('')
  const [deleting, setDeleting] = useState<Holiday | null>(null)
  const canAdd = /^\d{4}-\d{2}-\d{2}$/.test(date) && nameAr.trim().length > 1
  const submit = async () => {
    if (!canAdd) return
    try {
      await add.mutateAsync({ date, name_ar: nameAr.trim(), name_en: nameEn.trim() || null })
      setDate('')
      setNameAr('')
      setNameEn('')
      toast.success(t('commonSaved'))
    } catch (e) {
      toast.error(t(toAppError(e).key))
    }
  }
  return (
    <div className="flex flex-wrap items-start gap-5">
      <Card title={t('leavesTabHolidays')} className="min-w-0 flex-[2_1_520px]">
        <QueryState query={q}>
          {(rows) =>
            rows.length === 0 ? (
              <EmptyState title={t('commonEmpty')} />
            ) : (
              <ul className="divide-bd flex flex-col divide-y">
                {rows.map((h) => (
                  <li
                    key={h.id}
                    className={`flex items-center justify-between gap-3 py-2.5 ${h.date < today ? 'text-tx3' : ''}`}
                  >
                    <span className="flex flex-col">
                      <span className="font-medium">{pick(lang, h.name_ar, h.name_en)}</span>
                      <span className="text-tx2 text-xs">{formatDateLong(h.date, lang)}</span>
                    </span>
                    {!readOnly && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${t('commonDelete')} — ${pick(lang, h.name_ar, h.name_en)}`}
                        onClick={() => setDeleting(h)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
        <span className="text-tx3 text-xs">{t('leavesHolidaysNote')}</span>
      </Card>
      {!readOnly && (
        <Card title={t('leavesHolidayAdd')} className="min-w-0 flex-[1_1_300px]">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <Field label={t('leavesHolidayDate')}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={`${t('leavesHolidayName')} (${t('webLangAr')})`}>
              <Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
            </Field>
            <Field label={`${t('leavesHolidayName')} (${t('webLangEn')})`}>
              <Input dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
            </Field>
            <Button type="submit" disabled={!canAdd || add.isPending}>
              {t('leavesHolidayAdd')}
            </Button>
          </form>
        </Card>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('commonDelete')}
        body={
          deleting
            ? `${pick(lang, deleting.name_ar, deleting.name_en)} · ${formatDateLong(deleting.date, lang)}`
            : undefined
        }
        confirmLabel={t('commonDelete')}
        danger
        onConfirm={async () => {
          try {
            await remove.mutateAsync(deleting!.id)
            toast.success(t('commonDeleted'))
          } catch (e) {
            toast.error(t(toAppError(e).key))
          }
        }}
      />
    </div>
  )
}
