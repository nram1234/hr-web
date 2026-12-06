/** Downloads a workbook (exceljs loaded on demand). Sheets are RTL in Arabic. */
export async function downloadXlsx(
  filename: string,
  sheets: { name: string; rows: (string | number)[][] }[],
  lang: 'ar' | 'en',
) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  for (const s of sheets) {
    // sheet names: max 31 chars, no []:*?/\
    const ws = wb.addWorksheet(s.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31), {
      views: [{ rightToLeft: lang === 'ar' }],
    })
    s.rows.forEach((r) => ws.addRow(r))
    ws.getRow(1).font = { bold: true }
    ws.columns.forEach((c) => (c.width = 20))
  }
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
