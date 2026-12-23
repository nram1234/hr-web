import ExcelJS from 'exceljs'
import {
  cellText,
  headerKey,
  normaliseDate,
  parseWorkbook,
  IMPORT_COLUMNS,
  TEMPLATE_EXAMPLE,
  parseImportFile,
  UnreadableFile,
} from './parser'

function book(rows: unknown[][]) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('S')
  rows.forEach((r) => ws.addRow(r))
  return wb
}

test('headers: Arabic, English (any case) and raw keys; unknown ones reported', () => {
  expect(headerKey('الاسم بالعربي')).toBe('full_name_ar')
  expect(headerKey('employee NUMBER')).toBe('employee_no')
  expect(headerKey('work_type')).toBe('work_type')
  expect(headerKey('الراتب')).toBeNull()
})

test('cells: dates, whole and decimal numbers, rich text, formulas, Arabic digits', () => {
  expect(cellText(new Date(Date.UTC(2024, 0, 15)))).toBe('2024-01-15')
  expect(cellText(201001234567)).toBe('201001234567')
  expect(cellText(1.5)).toBe('1.5')
  expect(cellText({ richText: [{ text: 'منى ' }, { text: 'خالد' }] })).toBe('منى خالد')
  expect(cellText({ formula: 'A1', result: 42 } as never)).toBe('42')
  expect(cellText({ text: 'mona@x.com', hyperlink: 'mailto:mona@x.com' })).toBe('mona@x.com')
  expect(cellText(' ٠١٠٠١٢٣٤٥٦٧ ')).toBe('01001234567')
  expect(cellText(null)).toBe('')
})

test('typed dates are normalised (y-m-d, d/m/y), others passed through', () => {
  expect(normaliseDate('2024/1/5')).toBe('2024-01-05')
  expect(normaliseDate('15/01/2024')).toBe('2024-01-15')
  expect(normaliseDate('15.1.2024')).toBe('2024-01-15')
  expect(normaliseDate('next week')).toBe('next week')
})

test('Arabic template: rows keyed for the RPC, empty rows skipped, unknown header listed', () => {
  const wb = book([
    [...IMPORT_COLUMNS.map((c) => c[1]), 'الراتب'],
    TEMPLATE_EXAMPLE,
    [],
    ['E-201', 'كريم', null, null, 1001234567, null, null, null, null, null, 'مكتبي', new Date(Date.UTC(2023, 5, 1))],
  ])
  const p = parseWorkbook(wb)
  expect(p.unknownHeaders).toEqual(['الراتب'])
  expect(p.rows).toHaveLength(2)
  expect(p.rows[0]).toMatchObject({
    employee_no: 'E-200',
    full_name_ar: 'منى خالد',
    email: 'mona@company.com',
    work_type: 'ميداني',
    hired_at: '2024-01-15',
  })
  expect(p.rows[1]).toEqual({
    employee_no: 'E-201',
    full_name_ar: 'كريم',
    phone: '1001234567',
    work_type: 'مكتبي',
    hired_at: '2023-06-01',
  })
})

test('English headers in another order, typed d/m/y date', () => {
  const wb = book([
    ['Email', 'Name (Arabic)', 'Hire date', 'Work type'],
    ['sara@x.com', 'سارة', '3/2/2025', 'remote'],
  ])
  expect(parseWorkbook(wb).rows).toEqual([
    { email: 'sara@x.com', full_name_ar: 'سارة', hired_at: '2025-02-03', work_type: 'remote' },
  ])
})

test('a damaged file or one that is not really .xlsx is reported as unreadable', async () => {
  await expect(parseImportFile(new File(['not a workbook'], 'staff.xlsx'))).rejects.toBeInstanceOf(UnreadableFile)
})
