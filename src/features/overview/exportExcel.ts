import type { TFunction } from 'i18next'
import type { TenantToday, TrendDay } from './api'
import { KPI_ORDER } from './api'

/** Builds the overview workbook (exceljs loaded on demand) and returns its rows for testing. */
export function overviewRows(today: TenantToday, trend: TrendDay[], t: TFunction, lang: 'ar' | 'en') {
  return {
    status: [
      [t('webXlsStatus'), t('webXlsCount')],
      ...KPI_ORDER.map((k) => [t(k.label), today.counts[k.key]]),
      [t('webXlsTotal'), today.total],
    ],
    branches: [
      [t('webXlsBranch'), t('webXlsOnSite'), t('webXlsTotal')],
      ...today.by_branch.map((b) => [lang === 'en' ? (b.name_en ?? b.name_ar) : b.name_ar, b.on_site, b.total]),
    ],
    trend: [[t('webXlsDate'), t('statusOnTime'), t('statusLate')], ...trend.map((d) => [d.date, d.on_time, d.late])],
  }
}

export async function exportOverview(today: TenantToday, trend: TrendDay[], t: TFunction, lang: 'ar' | 'en') {
  const { default: ExcelJS } = await import('exceljs')
  const rows = overviewRows(today, trend, t, lang)
  const wb = new ExcelJS.Workbook()
  const add = (name: string, data: (string | number)[][]) => {
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: lang === 'ar' }] })
    data.forEach((r) => ws.addRow(r))
    ws.getRow(1).font = { bold: true }
    ws.columns.forEach((c) => (c.width = 22))
  }
  add(t('webXlsSheetToday'), rows.status)
  add(t('webXlsSheetBranches'), rows.branches)
  add(t('webXlsSheetTrend'), rows.trend)
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = `overview-${today.date}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
