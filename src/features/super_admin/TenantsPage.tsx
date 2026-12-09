import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { Plus, Search, ShieldCheck } from 'lucide-react'
import { PageHeader, FilterBar } from '@/components/PageHeader'
import { KpiTile } from '@/components/KpiTile'
import { DataTable } from '@/components/DataTable'
import { Segmented } from '@/components/Select'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/States'
import { pick } from '@/features/session/useMe'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { CreateTenantDialog } from './CreateTenantDialog'
import { TenantStatusChip, RenewalText, SeatsBar } from './parts'
import { countryLabel, useTenants, type TenantRow, type TenantStatus } from './api'

type Filter = 'all' | TenantStatus

/** الشركات — Tenants.dc.html. Subscriptions and usage only; no employee data. */
export default function TenantsPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>('all')
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setSearch(input), 300)
    return () => clearTimeout(id)
  }, [input])
  const q = useTenants(search, filter === 'all' ? null : filter)
  const k = q.data?.kpis
  const n = (v: number | undefined) => (v === undefined ? '—' : formatNumber(v, lang))

  const columns = useMemo<ColumnDef<TenantRow, unknown>[]>(
    () => [
      {
        id: 'company',
        header: t('saColCompany'),
        cell: ({ row: { original: r } }) => (
          <div className="flex flex-col">
            <b className="font-semibold">{pick(lang, r.name, r.name_en)}</b>
            <span className="text-tx3 text-xs">
              <span dir="ltr">{r.code}</span> · {countryLabel(t, r.country)}
            </span>
          </div>
        ),
      },
      {
        id: 'plan',
        header: t('saColPlan'),
        cell: ({ row: { original: r } }) => pick(lang, r.plan_name_ar, r.plan_name_en) || '—',
      },
      {
        id: 'employees',
        header: t('saColEmployees'),
        cell: ({ row: { original: r } }) => <SeatsBar used={r.employees_used} seats={r.seats} />,
      },
      {
        id: 'status',
        header: t('saColStatus'),
        cell: ({ row: { original: r } }) => <TenantStatusChip status={r.status} />,
      },
      {
        id: 'renewal',
        header: t('saColRenewal'),
        cell: ({ row: { original: r } }) => (
          <RenewalText status={r.status} periodEnd={r.current_period_end} trialEnds={r.trial_ends_at} />
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{t('saManage')}</span>,
        cell: ({ row: { original: r } }) => (
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              void navigate(`/sa/tenants/${r.id}`)
            }}
          >
            {t('saManage')}
          </Button>
        ),
      },
    ],
    [t, lang, navigate],
  )

  return (
    <>
      <PageHeader
        title={t('saTenantsTitle')}
        subtitle={t('saTenantsSubtitle')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> {t('saAddTenant')}
          </Button>
        }
      />
      <div
        role="note"
        className="rounded-card bg-tint text-tx flex items-start gap-2.5 px-4 py-3 text-sm leading-relaxed"
      >
        <ShieldCheck className="text-brand mt-0.5 size-4.5 shrink-0" aria-hidden />
        {t('webSaPrivacyNote')}
      </div>
      <section aria-label={t('webSaKpis')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          label={t('saKpiActive')}
          value={n(k?.active)}
          tone="ok"
          sub={k && t('saKpiActiveNew', { n: formatNumber(k.active_new_this_month, lang) })}
        />
        <KpiTile
          label={t('saKpiTrial')}
          value={n(k?.trial)}
          tone="leave"
          sub={k && t('saKpiTrialEnding', { n: formatNumber(k.trial_ending_this_week, lang) })}
        />
        <KpiTile label={t('saKpiEmployees')} value={n(k?.employees_total)} sub={t('saKpiEmployeesHint')} />
        <KpiTile label={t('saKpiPastDue')} value={n(k?.past_due)} tone="late" sub={t('webSaPastDueHint')} />
      </section>
      <FilterBar>
        <label className="rounded-control border-bd bg-surface focus-within:border-brand flex h-10.5 min-w-64 flex-1 items-center gap-2 border px-3.5 md:flex-none">
          <Search className="text-tx2 size-4.5" aria-hidden />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('saSearchHint')}
            aria-label={t('commonSearch')}
            className="placeholder:text-tx3 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        <div className="max-w-full overflow-x-auto">
          <Segmented<Filter>
            label={t('saColStatus')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('commonAll') },
              { value: 'active', label: t('saStatusActive') },
              { value: 'trial', label: t('saStatusTrial') },
              { value: 'past_due', label: t('saStatusPastDue') },
              { value: 'suspended', label: t('saStatusSuspended') },
            ]}
          />
        </div>
      </FilterBar>
      <DataTable
        caption={t('saTenantsTitle')}
        columns={columns}
        data={q.data?.rows ?? []}
        rowId={(r) => r.id}
        loading={q.isPending}
        error={q.error}
        onRetry={() => void q.refetch()}
        onRowClick={(r) => void navigate(`/sa/tenants/${r.id}`)}
        empty={<EmptyState title={t('webSaNoTenants')} />}
      />
      {creating && (
        <CreateTenantDialog onClose={() => setCreating(false)} onCreated={(id) => void navigate(`/sa/tenants/${id}`)} />
      )}
    </>
  )
}
