// Excel import (exceljs, loaded on demand). Mirrors Dashboard/lib/features/employees/domain/import_parser.dart.
import type { CellValue, Workbook } from 'exceljs'
import { toLatinDigits } from '@/lib/digits'

/** key (sent to `import_employees`) ↔ Arabic / English header. */
export const IMPORT_COLUMNS = [
  ['employee_no', 'الرقم الوظيفي', 'Employee number'],
  ['full_name_ar', 'الاسم بالعربي', 'Name (Arabic)'],
  ['full_name_en', 'الاسم بالإنجليزي', 'Name (English)'],
  ['email', 'الإيميل', 'Email'],
  ['phone', 'الموبايل', 'Phone'],
  ['job_title', 'المسمى الوظيفي', 'Job title'],
  ['department', 'القسم', 'Department'],
  ['branch', 'الفرع', 'Branch'],
  ['shift', 'الوردية', 'Shift'],
  ['manager', 'المدير (إيميل أو رقم وظيفي)', 'Manager (email or employee number)'],
  ['work_type', 'نوع العمل', 'Work type'],
  ['hired_at', 'تاريخ التعيين', 'Hire date'],
  ['gender', 'النوع (أنثى / ذكر)', 'Gender (female / male)'],
] as const
/** `import_employees` accepts at most 2000 rows. */
export const MAX_ROWS = 2000
export type ImportKey = (typeof IMPORT_COLUMNS)[number][0]
export type ImportRow = Partial<Record<ImportKey, string>>
export interface ParsedImport {
  rows: ImportRow[]
  unknownHeaders: string[]
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const iso = (d: Date) => `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

/** A cell as the string the RPC expects: dates → YYYY-MM-DD, whole numbers without ".0", rich text / formulas / links → text. */
export function cellText(v: CellValue | undefined): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return iso(v)
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'string') return toLatinDigits(v.trim())
  if (typeof v === 'object') {
    if ('richText' in v)
      return toLatinDigits(
        v.richText
          .map((r) => r.text)
          .join('')
          .trim(),
      )
    if ('result' in v) return cellText(v.result as CellValue)
    if ('text' in v) return toLatinDigits(String(v.text).trim())
    if ('error' in v) return ''
  }
  return String(v).trim()
}

/** Normalises a typed date like 15/1/2024 or 2024/01/15 to YYYY-MM-DD; anything else is passed through for the server to reject. */
export function normaliseDate(s: string): string {
  const t = s.trim()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t)
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t)
  if (m) return `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`
  return t
}

export function headerKey(h: string): ImportKey | null {
  const s = h.trim()
  const c = IMPORT_COLUMNS.find(([k, ar, en]) => k === s || ar === s || en.toLowerCase() === s.toLowerCase())
  return c ? c[0] : null
}

/** First sheet: row 1 = headers (Arabic, English or keys), following non-empty rows = employees. */
export function parseWorkbook(wb: Workbook): ParsedImport {
  const ws = wb.worksheets[0]
  if (!ws || ws.rowCount === 0) return { rows: [], unknownHeaders: [] }
  const keys = new Map<number, ImportKey>()
  const unknownHeaders: string[] = []
  ws.getRow(1).eachCell((cell, col) => {
    const h = cellText(cell.value)
    if (!h) return
    const k = headerKey(h)
    if (k) keys.set(col, k)
    else unknownHeaders.push(h)
  })
  const rows: ImportRow[] = []
  ws.eachRow((row, n) => {
    if (n === 1) return
    const r: ImportRow = {}
    keys.forEach((k, col) => {
      let v = cellText(row.getCell(col).value)
      if (k === 'hired_at' && v) v = normaliseDate(v)
      if (v) r[k] = v
    })
    if (Object.keys(r).length) rows.push(r)
  })
  return { rows, unknownHeaders }
}

export class UnreadableFile extends Error {}

export async function parseImportFile(file: Blob): Promise<ParsedImport> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(await file.arrayBuffer())
  } catch {
    throw new UnreadableFile() // damaged, or not really an .xlsx
  }
  return parseWorkbook(wb)
}

export const TEMPLATE_EXAMPLE = [
  'E-200',
  'منى خالد',
  'Mona Khaled',
  'mona@company.com',
  '+201001234567',
  'مندوبة مبيعات',
  'المبيعات',
  'المقر · القاهرة الجديدة',
  'مرن',
  'tarek@company.com',
  'ميداني',
  '2024-01-15',
]

export async function templateBlob(lang: 'ar' | 'en'): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(lang === 'ar' ? 'الموظفين' : 'Employees', { views: [{ rightToLeft: lang === 'ar' }] })
  ws.addRow(IMPORT_COLUMNS.map(([, ar, en]) => (lang === 'ar' ? ar : en)))
  ws.addRow(TEMPLATE_EXAMPLE)
  ws.getRow(1).font = { bold: true }
  ws.columns.forEach((c) => (c.width = 24))
  const buf = await wb.xlsx.writeBuffer()
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
