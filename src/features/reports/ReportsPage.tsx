import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Download, Lightbulb, Printer } from 'lucide-react'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { Card, FilterBar, PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { Dot, StatusChip } from '@/components/StatusChip'
import { EmptyState, ErrorState, LoadingBlock } from '@/components/States'
import { Button } from '@/components/ui/button'
import { useOrgFilters } from '@/features/org/useOrg'
import { pick, useTenantTimezone } from '@/features/session/useMe'
import { BAND } from '@/features/evaluations/logic'
import { formatMonth, formatNumber, localDateKey } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { downloadXlsx } from '@/lib/xlsx'
import { cn } from '@/lib/utils'
import { useReport } from './api'
import { excelRows, normalise, REPORT_KEYS, REPORTS, type Filters, type ReportKey, type Row } from './defs'

const WORK_TYPES = ['office', 'remote', 'field', 'hybrid'] as const
const TONE_BG: Record<string, string> = {
  ok: 'bg-ok',
  late: 'bg-late',
  absent: 'bg-absent',
  leave: 'bg-leave',
  brand: 'bg-brand',
  remote: 'bg-remote',
  field: 'bg-field',
  holiday: 'bg-holiday',
}

/** التقارير — Reports.dc.html. URL: ?r=<report>&month=YYYY-MM&dep=<id>&wt=<work type> */
export default function ReportsPage() {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const tz = useTenantTimezone()
  const thisMonth = localDateKey(new Date(), tz).slice(0, 7)
  const [params, setParams] = useSearchParams()
  const key: ReportKey = (REPORT_KEYS as readonly string[]).includes(params.get('r') ?? '')
    ? (params.get('r') as ReportKey)
    : 'attendance'
  const rawMonth = params.get('month')
  const filters: Filters = {
    month: rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) && rawMonth <= thisMonth ? rawMonth : thisMonth,
    department: params.get('dep') || null,
    workType: (WORK_TYPES as readonly string[]).includes(params.get('wt') ?? '') ? params.get('wt') : null,
  }
  const def = REPORTS[key]
  const org = useOrgFilters()
  const report = useReport(key, filters)
  const rows = report.data ? normalise(key, report.data, lang, t, filters) : []
  const chart = def.chart(rows, t, lang)
  const insight = rows.length ? def.insight(rows, t, lang) : null
  const max = Math.max(1, ...chart.rows.flatMap((r) => r.values))

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  const exportExcel = () =>
    void downloadXlsx(
      `${key}-${def.uses.month ? filters.month : thisMonth}.xlsx`,
      [{ name: t(`rep_${key}`), rows: excelRows(def, rows, t, lang) }],
      lang,
    )

  return (
    <>
      <PageHeader title={t('repTitle')} subtitle={t('repSubtitle')} />
      <FilterBar>
        {def.uses.month && (
          <MonthSwitcher
            month={filters.month}
            max={thisMonth}
            onChange={(m) => set({ month: m === thisMonth ? null : m })}
          />
        )}
        {def.uses.department && (
          <Select
            aria-label={t('repColDepartment')}
            value={filters.department ?? ''}
            onChange={(e) => set({ dep: e.target.value })}
          >
            <option value="">{t('commonAllDepartments')}</option>
            {(org.data?.departments ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {pick(lang, d.name_ar, d.name_en)}
              </option>
            ))}
          </Select>
        )}
        {def.uses.workType && (
          <Select
            aria-label={t('employeesFieldWorkType')}
            value={filters.workType ?? ''}
            onChange={(e) => set({ wt: e.target.value })}
          >
            <option value="">{t('commonAllTypes')}</option>
            {WORK_TYPES.map((w) => (
              <option key={w} value={w}>
                {t(`workType${w[0]!.toUpperCase()}${w.slice(1)}`)}
              </option>
            ))}
          </Select>
        )}
        <span className="flex-1" />
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden />
          {t('commonExportPdf')}
        </Button>
        <Button size="sm" disabled={!rows.length} onClick={exportExcel}>
          <Download aria-hidden />
          {t('commonExportExcel')}
        </Button>
      </FilterBar>

      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <nav aria-label={t('repTitle')} className="flex flex-col gap-2 print:hidden">
          {REPORT_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === key}
              onClick={() => set({ r: k === 'attendance' ? null : k })}
              className={cn(
                'rounded-card flex flex-col items-start gap-0.5 border p-3.5 text-start',
                k === key ? 'border-brand bg-tint border-[1.5px]' : 'border-bd bg-surface hover:bg-sunken',
              )}
            >
              <b className={cn('text-sm font-semibold', k === key ? 'text-brand' : 'text-tx')}>{t(`rep_${k}`)}</b>
              <span className="text-tx2 text-xs">{t(`rep_${k}_desc`)}</span>
            </button>
          ))}
        </nav>

        <Card
          title={t(`rep_${key}`)}
          actions={
            <span className="text-tx2 text-[13px]">
              {def.uses.month ? t('repPanelSub', { month: formatMonth(filters.month, lang) }) : t('repPanelSubLatest')}
            </span>
          }
        >
          {report.isPending ? (
            <LoadingBlock rows={6} />
          ) : report.error ? (
            <ErrorState error={report.error} onRetry={() => void report.refetch()} />
          ) : rows.length === 0 ? (
            <EmptyState title={t('repEmpty')} body={key === 'salaries' ? t('repEmptySalaries') : undefined} />
          ) : (
            <>
              <section aria-label={t(chart.titleKey)} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold">{t(chart.titleKey)}</h3>
                  <div className="text-tx2 flex gap-4 text-xs">
                    {chart.series.map((s) => (
                      <span key={s.labelKey} className="flex items-center gap-1.5">
                        <Dot tone={s.tone} />
                        {t(s.labelKey)}
                      </span>
                    ))}
                  </div>
                </div>
                <ul className="flex flex-col gap-3">
                  {chart.rows.slice(0, 12).map((r) => (
                    <li
                      key={r.label}
                      className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-sm"
                    >
                      <span className="truncate">{r.label}</span>
                      <div className="flex flex-col gap-1" aria-hidden>
                        {r.values.map((v, i) => (
                          <div key={i} className="bg-sunken rounded-pill h-2 overflow-hidden">
                            <div
                              className={cn('h-full', TONE_BG[chart.series[i]?.tone ?? 'brand'])}
                              style={{ width: `${Math.max(v > 0 ? 2 : 0, Math.round((v / max) * 100))}%` }}
                            />
                          </div>
                        ))}
                      </div>
                      <span className="num text-tx2 text-xs whitespace-nowrap">{r.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
              {insight && (
                <p className="rounded-card bg-tint text-brand flex items-start gap-2 p-3 text-sm leading-relaxed">
                  <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <b className="font-semibold">{t('repInsightLabel')}</b> {insight}
                  </span>
                </p>
              )}
              <ReportTable rows={rows} reportKey={key} />
            </>
          )}
        </Card>
      </div>
    </>
  )
}

function ReportTable({ rows, reportKey }: { rows: Row[]; reportKey: ReportKey }) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  const def = REPORTS[reportKey]
  const cell = (r: Row, key: string, kind?: string) => {
    const v = r[key]
    if (v === null || v === undefined || v === '') return '—'
    if (kind === 'num') return formatNumber(Number(v), lang, { maximumFractionDigits: 1 })
    if (kind === 'money') return formatNumber(Number(v), lang, { maximumFractionDigits: 0 })
    if (kind === 'month') return formatMonth(String(v).slice(0, 7), lang)
    if (kind === 'band') {
      const b = BAND[String(v)]
      return b ? <StatusChip tone={b.tone} label={t(b.key)} size="sm" /> : String(v)
    }
    return String(v)
  }
  return (
    <div className="max-h-[520px] overflow-auto">
      <table className="w-full min-w-[640px] text-sm" aria-label={t(`rep_${reportKey}`)}>
        <thead className="bg-surface text-tx2 sticky top-0 text-xs">
          <tr className="border-bd border-b">
            {def.columns.map((c) => (
              <th key={c.key} scope="col" className="py-2.5 pe-3 text-start font-medium">
                {t(c.labelKey)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-bd divide-y">
          {rows.map((r, i) => (
            <tr key={i}>
              {def.columns.map((c) => (
                <td key={c.key} className={cn('py-2 pe-3', (c.kind === 'num' || c.kind === 'money') && 'num')}>
                  {cell(r, c.key, c.kind)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-tx3 mt-2 text-xs">{t('repRowsCount', { n: formatNumber(rows.length, lang) })}</p>
    </div>
  )
}
