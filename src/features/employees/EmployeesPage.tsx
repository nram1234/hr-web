import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { FileSpreadsheet, Mail, Plus, Search } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { PageHeader, FilterBar } from '@/components/PageHeader'
import { DataTable } from '@/components/DataTable'
import { Select, Segmented } from '@/components/Select'
import { StatusChip } from '@/components/StatusChip'
import { EmptyState } from '@/components/States'
import { useOrgFilters } from '@/features/org/useOrg'
import { initials, pick, useTenantTimezone } from '@/features/session/useMe'
import { formatDateShort, formatNumber, localDateKey } from '@/lib/format'
import { ROUTES, isReadOnly } from '@/lib/auth'
import { useSession } from '@/features/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { EmployeeFormDialog } from './EmployeeFormDialog'
import { InviteDialog } from './InviteDialog'
import { ImportDialog } from './import/ImportDialog'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import {
  MISSING,
  parseQuery,
  toParams,
  useEmployeeCount,
  useEmployees,
  WORK_TYPES,
  type EmployeeQuery,
  type EmployeeRow,
  type MissingField,
} from './api'
import { shiftLabel } from './format'

const MISSING_KEY: Record<MissingField, string> = {
  shift: 'webMissingShift',
  account: 'webMissingAccount',
  manager: 'webMissingManager',
  gender: 'webMissingGender',
}
const TYPE_KEY: Record<string, string> = {
  office: 'workTypeOffice',
  remote: 'workTypeRemote',
  field: 'workTypeField',
  hybrid: 'workTypeHybrid',
}

export default function EmployeesPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const navigate = useNavigate()
  const tz = useTenantTimezone()
  const [params, setParams] = useSearchParams()
  const query = parseQuery(params)
  const update = (patch: Partial<EmployeeQuery>, resetPage = true) =>
    setParams(toParams({ ...query, ...(resetPage ? { page: 0 } : {}), ...patch }), { replace: true })
  const [search, setSearch] = useState(query.q)
  useEffect(() => {
    if (search === query.q) return
    const id = setTimeout(() => update({ q: search }), 300)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce only on input
  }, [search])

  const session = useSession()
  const readOnly = isReadOnly(session)
  const [dialog, setDialog] = useState<'add' | 'invite' | 'import' | null>(null)
  const today = localDateKey(new Date(), tz)
  const list = useEmployees(query, today)
  const count = useEmployeeCount()
  const org = useOrgFilters()

  const columns = useMemo<ColumnDef<EmployeeRow, unknown>[]>(
    () => [
      {
        id: lang === 'en' ? 'full_name_en' : 'full_name_ar',
        header: t('employeesColEmployee'),
        enableSorting: true,
        cell: ({ row: { original: e } }) => (
          <Link
            to={`${ROUTES.hr}/employees/${e.id}`}
            className="flex min-w-48 items-center gap-2.5"
            onClick={(ev) => ev.stopPropagation()}
          >
            <span className="bg-tint text-brand grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold">
              {initials(pick(lang, e.full_name_ar, e.full_name_en))}
            </span>
            <span className="flex min-w-0 flex-col">
              <b className="truncate font-semibold">{pick(lang, e.full_name_ar, e.full_name_en)}</b>
              <span className="text-tx2 truncate text-xs" dir="ltr">
                {e.email ?? e.phone ?? ''}
              </span>
            </span>
          </Link>
        ),
      },
      {
        id: 'department',
        header: t('employeesColDepartment'),
        cell: ({ row: { original: e } }) =>
          e.department ? pick(lang, e.department.name_ar, e.department.name_en) : '—',
      },
      {
        id: 'manager',
        header: t('employeesColManager'),
        cell: ({ row: { original: e } }) =>
          e.manager ? pick(lang, e.manager.full_name_ar, e.manager.full_name_en) : '—',
      },
      {
        id: 'work_type',
        header: t('employeesColType'),
        enableSorting: true,
        cell: ({ row: { original: e } }) => (
          <span className="rounded-pill bg-sunken text-tx2 inline-flex h-6 items-center px-2.5 text-xs whitespace-nowrap">
            {t(TYPE_KEY[e.work_type] ?? e.work_type)}
          </span>
        ),
      },
      {
        id: 'shift',
        header: t('employeesColShift'),
        cell: ({ row: { original: e } }) => (
          <span className="whitespace-nowrap">{e.shift ? shiftLabel(e.shift, lang) : '—'}</span>
        ),
      },
      {
        id: 'today',
        header: t('employeesColToday'),
        cell: ({ row: { original: e } }) =>
          e.status === 'invited' ? (
            <StatusChip status="invited" size="sm" />
          ) : e.status === 'terminated' ? (
            <span className="flex flex-col gap-0.5">
              <StatusChip tone="holiday" label={t('employeesStatusTerminated')} size="sm" />
              {e.ended_on && <span className="text-tx3 text-xs">{formatDateShort(e.ended_on, lang)}</span>}
            </span>
          ) : (
            <StatusChip status={e.today} size="sm" />
          ),
      },
      {
        id: 'device',
        header: t('employeesColDevice'),
        cell: ({ row: { original: e } }) =>
          e.mockToday ? (
            <span className="text-absent-tx">{t('employeesDeviceMock')}</span>
          ) : e.devicePending ? (
            <span className="text-late-tx">{t('employeesDevicePending')}</span>
          ) : e.device ? (
            <span className="text-tx2">{e.device.model ?? e.device.platform}</span>
          ) : (
            <span className="text-tx3">{t('employeesDeviceNone')}</span>
          ),
      },
    ],
    [t, lang],
  )

  const sortId =
    query.sort === 'full_name_ar' || query.sort === 'full_name_en'
      ? lang === 'en'
        ? 'full_name_en'
        : 'full_name_ar'
      : query.sort

  return (
    <>
      <PageHeader
        title={t('employeesTitle')}
        subtitle={
          count.data !== undefined && org.data
            ? t('employeesSubtitle', {
                n: formatNumber(count.data, lang),
                branches: formatNumber(org.data.branches.length, lang),
                departments: formatNumber(org.data.departments.length, lang),
              })
            : undefined
        }
        actions={
          !readOnly && (
            <>
              <Button variant="outline" onClick={() => setDialog('import')}>
                <FileSpreadsheet className="size-4" aria-hidden /> {t('employeesImport')}
              </Button>
              <Button variant="outline" onClick={() => setDialog('invite')}>
                <Mail className="size-4" aria-hidden /> {t('employeesInvite')}
              </Button>
              <Button onClick={() => setDialog('add')}>
                <Plus className="size-4" aria-hidden /> {t('employeesAdd')}
              </Button>
            </>
          )
        }
      />
      {dialog === 'add' && (
        <EmployeeFormDialog
          id={null}
          onClose={() => setDialog(null)}
          onSaved={(id) => void navigate(`${ROUTES.hr}/employees/${id}`)}
        />
      )}
      {dialog === 'invite' && <InviteDialog onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
      <FilterBar>
        <label className="rounded-control border-bd bg-surface focus-within:border-brand flex h-10.5 min-w-64 flex-1 items-center gap-2 border px-3.5 md:flex-none">
          <Search className="text-tx2 size-4.5" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('employeesSearchHint')}
            aria-label={t('commonSearch')}
            className="placeholder:text-tx3 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        <Segmented
          label={t('employeesType')}
          value={query.type ?? 'all'}
          onChange={(v) => update({ type: v === 'all' ? null : v })}
          options={[
            { value: 'all' as const, label: t('commonAll') },
            ...WORK_TYPES.map((w) => ({ value: w, label: t(TYPE_KEY[w]!) })),
          ]}
        />
        <Select
          aria-label={t('employeesColDepartment')}
          value={query.dept ?? ''}
          onChange={(e) => update({ dept: e.target.value || null })}
          className="w-auto min-w-36"
        >
          <option value="">{t('commonAllDepartments')}</option>
          {org.data?.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {pick(lang, d.name_ar, d.name_en)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('employeesColBranch')}
          value={query.branch ?? ''}
          onChange={(e) => update({ branch: e.target.value || null })}
          className="w-auto min-w-36"
        >
          <option value="">{t('commonAllBranches')}</option>
          {org.data?.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {pick(lang, b.name_ar, b.name_en)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('webMissingFilter')}
          value={query.missing ?? ''}
          onChange={(e) => update({ missing: (e.target.value || null) as MissingField | null })}
          className="w-auto min-w-36"
        >
          <option value="">{t('webMissingFilterNone')}</option>
          {MISSING.map((m) => (
            <option key={m} value={m}>
              {t(MISSING_KEY[m])}
            </option>
          ))}
        </Select>
        <button
          type="button"
          aria-pressed={query.devicePending}
          onClick={() => update({ devicePending: !query.devicePending })}
          className={cn(
            'rounded-control border-bd h-10.5 border px-3.5 text-sm',
            query.devicePending ? 'bg-late-bg text-late-tx border-transparent font-semibold' : 'bg-surface text-tx2',
          )}
        >
          {t('employeesDevicePending')}
        </button>
        <button
          type="button"
          aria-pressed={query.left}
          onClick={() => update({ left: !query.left })}
          className={cn(
            'rounded-control border-bd h-10.5 border px-3.5 text-sm',
            query.left ? 'bg-tint text-brand border-transparent font-semibold' : 'bg-surface text-tx2',
          )}
        >
          {t('employeesLeftFilter')}
        </button>
      </FilterBar>
      <DataTable
        caption={t('employeesTitle')}
        columns={columns}
        data={list.data?.rows ?? []}
        total={list.data?.total ?? 0}
        page={query.page}
        pageSize={query.size}
        sort={{ id: sortId, desc: query.desc }}
        onSortChange={(s) => update({ sort: s?.id ?? 'full_name_ar', desc: s?.desc ?? false })}
        onPageChange={(p) => update({ page: p }, false)}
        onPageSizeChange={(n) => update({ size: n })}
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        rowId={(r) => r.id}
        onRowClick={(r) => void navigate(`${ROUTES.hr}/employees/${r.id}`)}
        empty={<EmptyState title={t('employeesEmpty')} />}
      />
    </>
  )
}
