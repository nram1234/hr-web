// The Reports page (Reports.dc.html): one definition per report — RPC, table columns, department chart,
// insight line and Excel rows. Pure: no React, no Supabase (tested in defs.test.ts).
import type { TFunction } from 'i18next'
import type { Tone } from '@/components/StatusChip'
import type { Lang } from '@/lib/preferences'
import { formatMonth, formatNumber, intlLocale } from '@/lib/format'

export const REPORT_KEYS = [
  'attendance',
  'lateness',
  'overtime',
  'leaves',
  'projects',
  'evaluations',
  'turnover',
  'salaries',
] as const
export type ReportKey = (typeof REPORT_KEYS)[number]

export interface Filters {
  month: string // YYYY-MM
  department: string | null
  workType: string | null
}
export type Row = Record<string, unknown>

export type ColKind = 'text' | 'num' | 'money' | 'month' | 'band'
export interface Column {
  key: string
  labelKey: string
  kind?: ColKind
}
export interface Chart {
  titleKey: string
  series: { labelKey: string; tone: Tone }[]
  rows: { label: string; values: number[]; text: string }[]
}
export interface ReportDef {
  key: ReportKey
  rpc: string
  args: (f: Filters) => Record<string, unknown>
  /** filters that apply (others are hidden) */
  uses: { month: boolean; department: boolean; workType: boolean }
  columns: Column[]
  chart: (rows: Row[], t: TFunction, lang: Lang) => Chart
  insight: (rows: Row[], t: TFunction, lang: Lang) => string | null
}

const n = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v))
export const nameOf = (r: Row, lang: Lang) =>
  String((lang === 'en' ? r.full_name_en || r.full_name_ar : r.full_name_ar || r.full_name_en) ?? '')
export const deptOf = (r: Row, lang: Lang, t: TFunction) =>
  String((lang === 'en' ? r.department_en || r.department_ar : r.department_ar || r.department_en) ?? '') ||
  t('repNoDepartment')
const f1 = (v: number, lang: Lang) => formatNumber(Math.round(v * 10) / 10, lang)

/** Group rows by a label and reduce. */
function groupBy<T>(rows: Row[], label: (r: Row) => string, init: () => T, add: (acc: T, r: Row) => void) {
  const m = new Map<string, T>()
  for (const r of rows) {
    const k = label(r)
    let acc = m.get(k)
    if (!acc) m.set(k, (acc = init()))
    add(acc, r)
  }
  return m
}

const curOf = (r: Row) => String(r.currency ?? 'EGP')
const netByCurrency = (rows: Row[]) => {
  const m = new Map<string, number>()
  for (const r of rows) m.set(curOf(r), (m.get(curOf(r)) ?? 0) + n(r.net))
  return m
}

/** Sunday-first weekday name. */
export function weekdayName(dow: number, lang: Lang): string {
  return new Intl.DateTimeFormat(intlLocale(lang), { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2023, 0, 1 + dow)),
  )
}

const empArgs = (f: Filters) => ({
  p_month: `${f.month}-01`,
  p_department: f.department ?? undefined,
  p_work_type: f.workType ?? undefined,
})
const ALL = { month: true, department: true, workType: true }
const nameCol: Column = { key: '_name', labelKey: 'repColEmployee' }
const deptCol: Column = { key: '_dept', labelKey: 'repColDepartment' }

export const REPORTS: Record<ReportKey, ReportDef> = {
  attendance: {
    key: 'attendance',
    rpc: 'report_monthly_attendance',
    args: empArgs,
    uses: ALL,
    columns: [
      nameCol,
      deptCol,
      { key: 'scheduled_days', labelKey: 'repColScheduled', kind: 'num' },
      { key: 'present_days', labelKey: 'repColPresent', kind: 'num' },
      { key: 'late_days', labelKey: 'repColLateDays', kind: 'num' },
      { key: 'absent_days', labelKey: 'repColAbsent', kind: 'num' },
      { key: 'leave_days', labelKey: 'repColLeave', kind: 'num' },
      { key: 'worked_hours', labelKey: 'repColWorkedHours', kind: 'num' },
      { key: 'overtime_hours', labelKey: 'repColOvertimeHours', kind: 'num' },
    ],
    chart: (rows, t, lang) => {
      const g = groupBy(
        rows,
        (r) => deptOf(r, lang, t),
        () => ({ s: 0, p: 0 }),
        (a, r) => {
          a.s += n(r.scheduled_days)
          a.p += n(r.present_days)
        },
      )
      return {
        titleKey: 'repChartAttendance',
        series: [{ labelKey: 'repSeriesAttendanceRate', tone: 'ok' }],
        rows: [...g]
          .map(([label, a]) => {
            const pct = a.s ? Math.round((a.p * 100) / a.s) : 0
            return { label, values: [pct], text: `${formatNumber(pct, lang)}%` }
          })
          .sort((a, b) => a.values[0]! - b.values[0]!),
      }
    },
    insight: (rows, t, lang) => {
      const c = REPORTS.attendance.chart(rows, t, lang).rows.filter((r) => r.values[0]! > 0)
      if (!c.length) return null
      return t('repInsightAttendance', { dept: c[0]!.label, pct: formatNumber(c[0]!.values[0]!, lang) })
    },
  },
  lateness: {
    key: 'lateness',
    rpc: 'report_lateness_absence',
    args: empArgs,
    uses: ALL,
    columns: [
      nameCol,
      deptCol,
      { key: 'late_days', labelKey: 'repColLateDays', kind: 'num' },
      { key: 'late_minutes', labelKey: 'repColLateMinutes', kind: 'num' },
      { key: 'absent_days', labelKey: 'repColAbsent', kind: 'num' },
      { key: 'early_leave_minutes', labelKey: 'repColEarlyLeave', kind: 'num' },
    ],
    chart: (rows, t, lang) => {
      const g = groupBy(
        rows,
        (r) => deptOf(r, lang, t),
        () => ({ people: 0, late: 0, absent: 0 }),
        (a, r) => {
          a.people += 1
          a.late += n(r.late_minutes)
          a.absent += n(r.absent_days)
        },
      )
      return {
        titleKey: 'repChartLateness',
        series: [
          { labelKey: 'repSeriesLatePerEmployee', tone: 'late' },
          { labelKey: 'repSeriesAbsentDays', tone: 'absent' },
        ],
        rows: [...g]
          .map(([label, a]) => {
            const per = a.people ? Math.round(a.late / a.people) : 0
            return {
              label,
              values: [per, a.absent],
              text: t('repLatenessCell', { m: formatNumber(per, lang), d: formatNumber(a.absent, lang) }),
            }
          })
          .sort((a, b) => b.values[0]! - a.values[0]!),
      }
    },
    insight: (rows, t, lang) => {
      const c = REPORTS.lateness.chart(rows, t, lang).rows
      const top = c[0]
      if (!top || top.values[0] === 0) return null
      const dows = Array(7).fill(0) as number[]
      for (const r of rows.filter((r) => deptOf(r, lang, t) === top.label))
        ((r.late_by_dow as number[] | null) ?? []).forEach((v, i) => (dows[i] = dows[i]! + n(v)))
      const total = dows.reduce((s, v) => s + v, 0)
      const peak = dows.indexOf(Math.max(...dows))
      return total > 0
        ? t('repInsightLateness', {
            dept: top.label,
            pct: formatNumber(Math.round((dows[peak]! * 100) / total), lang),
            day: weekdayName(peak, lang),
          })
        : t('repInsightLatenessNoDay', { dept: top.label })
    },
  },
  overtime: {
    key: 'overtime',
    rpc: 'report_overtime',
    args: empArgs,
    uses: ALL,
    columns: [
      nameCol,
      deptCol,
      { key: 'overtime_days', labelKey: 'repColOvertimeDays', kind: 'num' },
      { key: 'overtime_hours', labelKey: 'repColOvertimeHours', kind: 'num' },
      { key: 'worked_hours', labelKey: 'repColWorkedHours', kind: 'num' },
    ],
    chart: (rows, t, lang) => {
      const g = groupBy(
        rows,
        (r) => deptOf(r, lang, t),
        () => ({ h: 0 }),
        (a, r) => (a.h += n(r.overtime_hours)),
      )
      return {
        titleKey: 'repChartOvertime',
        series: [{ labelKey: 'repSeriesOvertimeHours', tone: 'brand' }],
        rows: [...g]
          .map(([label, a]) => ({ label, values: [a.h], text: t('repHoursCell', { h: f1(a.h, lang) }) }))
          .sort((a, b) => b.values[0]! - a.values[0]!),
      }
    },
    insight: (rows, t, lang) => {
      if (!rows.length) return null
      const top = [...rows].sort((a, b) => n(b.overtime_hours) - n(a.overtime_hours))[0]!
      const total = rows.reduce((s, r) => s + n(r.overtime_hours), 0)
      return t('repInsightOvertime', {
        name: nameOf(top, lang),
        h: f1(n(top.overtime_hours), lang),
        total: f1(total, lang),
      })
    },
  },
  leaves: {
    key: 'leaves',
    rpc: 'report_leave_balances',
    args: empArgs,
    uses: ALL,
    columns: [
      nameCol,
      deptCol,
      { key: '_type', labelKey: 'repColLeaveType' },
      { key: 'entitled', labelKey: 'repColEntitled', kind: 'num' },
      { key: 'carried', labelKey: 'repColCarried', kind: 'num' },
      { key: 'used', labelKey: 'repColUsed', kind: 'num' },
      { key: 'pending', labelKey: 'repColPending', kind: 'num' },
      { key: 'available', labelKey: 'repColAvailable', kind: 'num' },
    ],
    chart: (rows, _t, lang) => {
      const g = groupBy(
        rows,
        (r) => String(r._type ?? ''),
        () => ({ used: 0, avail: 0 }),
        (a, r) => {
          a.used += n(r.used)
          a.avail += n(r.available)
        },
      )
      return {
        titleKey: 'repChartLeaves',
        series: [
          { labelKey: 'repSeriesUsed', tone: 'leave' },
          { labelKey: 'repSeriesAvailable', tone: 'ok' },
        ],
        rows: [...g].map(([label, a]) => ({
          label,
          values: [a.used, a.avail],
          text: `${f1(a.used, lang)} / ${f1(a.avail, lang)}`,
        })),
      }
    },
    insight: (rows, t, lang) => {
      const per = groupBy(
        rows,
        (r) => String(r.employee_id),
        () => ({ a: 0 }),
        (a, r) => (a.a += n(r.available)),
      )
      const high = [...per.values()].filter((x) => x.a > 15).length
      return rows.length ? t('repInsightLeaves', { n: formatNumber(high, lang), d: formatNumber(15, lang) }) : null
    },
  },
  projects: {
    key: 'projects',
    rpc: 'report_project_hours',
    args: empArgs,
    uses: ALL,
    columns: [
      { key: 'project_name', labelKey: 'repColProject' },
      nameCol,
      deptCol,
      { key: 'approved_hours', labelKey: 'repColApproved', kind: 'num' },
      { key: 'pending_hours', labelKey: 'repColPendingHours', kind: 'num' },
      { key: 'month_hours', labelKey: 'repColMonthHours', kind: 'num' },
      { key: 'hours_budget', labelKey: 'repColBudget', kind: 'num' },
    ],
    chart: (rows, t, lang) => {
      const g = groupBy(
        rows,
        (r) => String(r.project_name ?? ''),
        () => ({ h: 0 }),
        (a, r) => (a.h += n(r.month_hours)),
      )
      return {
        titleKey: 'repChartProjects',
        series: [{ labelKey: 'repSeriesMonthHours', tone: 'brand' }],
        rows: [...g]
          .map(([label, a]) => ({ label, values: [a.h], text: t('repHoursCell', { h: f1(a.h, lang) }) }))
          .sort((a, b) => b.values[0]! - a.values[0]!),
      }
    },
    insight: (rows, t, lang) => {
      const c = REPORTS.projects.chart(rows, t, lang).rows
      const total = c.reduce((s, r) => s + r.values[0]!, 0)
      if (!c.length || !total) return null
      return t('repInsightProjects', {
        project: c[0]!.label,
        pct: formatNumber(Math.round((c[0]!.values[0]! * 100) / total), lang),
      })
    },
  },
  evaluations: {
    key: 'evaluations',
    rpc: 'report_evaluation_distribution',
    args: (f) => ({ p_department: f.department ?? undefined, p_work_type: f.workType ?? undefined }),
    uses: { month: false, department: true, workType: true },
    columns: [
      nameCol,
      deptCol,
      { key: 'final_total', labelKey: 'repColFinal', kind: 'num' },
      { key: 'band', labelKey: 'repColBand', kind: 'band' },
    ],
    chart: (rows, _t, lang) => {
      const buckets: [string, number, number][] = [
        ['<60', 0, 60],
        ['60–69', 60, 70],
        ['70–79', 70, 80],
        ['80–89', 80, 90],
        ['90+', 90, 1000],
      ]
      return {
        titleKey: 'repChartEvaluations',
        series: [{ labelKey: 'repSeriesPeople', tone: 'brand' }],
        rows: buckets.map(([label, lo, hi]) => {
          const c = rows.filter((r) => n(r.final_total) >= lo && n(r.final_total) < hi).length
          return { label, values: [c], text: formatNumber(c, lang) }
        }),
      }
    },
    insight: (rows, t, lang) => {
      if (!rows.length) return null
      const avg = rows.reduce((s, r) => s + n(r.final_total), 0) / rows.length
      const ex = rows.filter((r) => r.band === 'excellent').length
      return t('repInsightEvaluations', {
        avg: f1(avg, lang),
        n: formatNumber(ex, lang),
        pct: formatNumber(Math.round((ex * 100) / rows.length), lang),
      })
    },
  },
  turnover: {
    key: 'turnover',
    rpc: 'report_turnover',
    args: empArgs,
    uses: ALL,
    columns: [
      { key: 'period_month', labelKey: 'repColMonth', kind: 'month' },
      { key: 'headcount_start', labelKey: 'repColHeadcountStart', kind: 'num' },
      { key: 'joined', labelKey: 'repColJoined', kind: 'num' },
      { key: 'left_count', labelKey: 'repColLeft', kind: 'num' },
      { key: 'headcount_end', labelKey: 'repColHeadcountEnd', kind: 'num' },
      { key: 'turnover_pct', labelKey: 'repColTurnover', kind: 'num' },
    ],
    chart: (rows, _t, lang) => ({
      titleKey: 'repChartTurnover',
      series: [
        { labelKey: 'repSeriesJoined', tone: 'ok' },
        { labelKey: 'repSeriesLeft', tone: 'absent' },
      ],
      rows: rows.map((r) => ({
        label: formatMonth(String(r.period_month).slice(0, 7), lang),
        values: [n(r.joined), n(r.left_count)],
        text: `+${formatNumber(n(r.joined), lang)} / −${formatNumber(n(r.left_count), lang)}`,
      })),
    }),
    insight: (rows, t, lang) => {
      if (!rows.length) return null
      const joined = rows.reduce((s, r) => s + n(r.joined), 0)
      const left = rows.reduce((s, r) => s + n(r.left_count), 0)
      const avg = rows.reduce((s, r) => s + (n(r.headcount_start) + n(r.headcount_end)) / 2, 0) / rows.length
      return t('repInsightTurnover', {
        pct: f1(avg ? (left * 100) / avg : 0, lang),
        j: formatNumber(joined, lang),
        l: formatNumber(left, lang),
      })
    },
  },
  salaries: {
    key: 'salaries',
    rpc: 'payroll_department_totals',
    args: (f) => ({ p_month: `${f.month}-01` }),
    uses: { month: true, department: true, workType: false },
    columns: [
      deptCol,
      { key: 'employees', labelKey: 'repColEmployees', kind: 'num' },
      { key: 'gross', labelKey: 'repColGross', kind: 'money' },
      { key: 'overtime_pay', labelKey: 'repColOvertimePay', kind: 'money' },
      { key: 'deductions', labelKey: 'repColDeductions', kind: 'money' },
      { key: 'adjustments', labelKey: 'repColAdjustments', kind: 'money' },
      { key: 'net', labelKey: 'repColNet', kind: 'money' },
      { key: 'currency', labelKey: 'payFieldCurrency' },
    ],
    chart: (rows, t, lang) => {
      const nets = netByCurrency(rows)
      const mixed = nets.size > 1
      return {
        titleKey: 'repChartSalaries',
        series: [{ labelKey: 'repSeriesNet', tone: 'brand' }],
        rows: rows
          .map((r) => {
            const dept = deptOf({ department_ar: r.name_ar, department_en: r.name_en }, lang, t)
            const net = formatNumber(Math.round(n(r.net)), lang)
            if (!mixed) return { label: dept, values: [n(r.net)], text: net }
            // different currencies can't share a scale: the bar is the share of that currency's total
            const total = nets.get(curOf(r)) ?? 0
            const pct = total > 0 ? Math.max(0, Math.round((n(r.net) * 100) / total)) : 0
            return {
              label: `${dept} · ${curOf(r)}`,
              values: [pct],
              text: `${net} ${curOf(r)} · ${formatNumber(pct, lang)}%`,
            }
          })
          .sort((a, b) => b.values[0]! - a.values[0]!),
      }
    },
    insight: (rows, t, lang) =>
      [...netByCurrency(rows)]
        .filter(([, total]) => total)
        .map(([cur, total]) => {
          const top = rows.filter((r) => curOf(r) === cur).sort((a, b) => n(b.net) - n(a.net))[0]!
          return t('repInsightSalaries', {
            total: formatNumber(Math.round(total), lang),
            cur,
            dept: deptOf({ department_ar: top.name_ar, department_en: top.name_en }, lang, t),
            pct: formatNumber(Math.round((n(top.net) * 100) / total), lang),
          })
        })
        .join(' ') || null,
  },
}

/** Rows as the table and Excel show them: names / department / leave type resolved for the language. */
export function normalise(key: ReportKey, rows: Row[], lang: Lang, t: TFunction, f: Filters): Row[] {
  let out: Row[] = rows.map((r) => ({
    ...r,
    _name: nameOf(r, lang),
    _dept:
      key === 'salaries' ? deptOf({ department_ar: r.name_ar, department_en: r.name_en }, lang, t) : deptOf(r, lang, t),
    _type: lang === 'en' ? r.leave_type_en || r.leave_type_ar : r.leave_type_ar || r.leave_type_en,
  }))
  // payroll totals are per department: the department filter applies here
  if (key === 'salaries' && f.department) out = out.filter((r) => r.department_id === f.department)
  return out
}

/** Header + rows for Excel (numbers stay numbers). */
export function excelRows(def: ReportDef, rows: Row[], t: TFunction, lang: Lang): (string | number)[][] {
  return [
    def.columns.map((c) => t(c.labelKey)),
    ...rows.map((r) =>
      def.columns.map((c) => {
        const v = r[c.key]
        if (c.kind === 'num' || c.kind === 'money') return v === null || v === undefined ? '' : Number(v)
        if (c.kind === 'month') return formatMonth(String(v).slice(0, 7), lang)
        if (c.kind === 'band') return v ? t(`evBand_${String(v)}`) : ''
        return v === null || v === undefined ? '' : String(v)
      }),
    ),
  ]
}
