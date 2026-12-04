import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ColumnDef, RowSelectionState } from '@tanstack/react-table'
import { StatusChip, ChannelBadge } from './StatusChip'
import { KpiTile } from './KpiTile'
import { DataTable, selectColumn, type SortState } from './DataTable'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorState } from './States'
import { setLang } from '@/test/utils'

afterEach(() => setLang('ar'))

test('status chip = dot + word, in Arabic and English', () => {
  setLang('ar')
  const { container, rerender } = render(<StatusChip status="late" />)
  expect(screen.getByText('متأخر')).toBeInTheDocument()
  expect(container.querySelector('[aria-hidden].bg-late')).not.toBeNull()
  setLang('en')
  rerender(<StatusChip status="late" />)
  expect(screen.getByText('Late')).toBeInTheDocument()
  rerender(<StatusChip status="something_new" />)
  expect(screen.getByText('something_new')).toBeInTheDocument()
})

test('channel badge only for web', () => {
  const { rerender } = render(<ChannelBadge channel="web" />)
  expect(screen.getByText('ويب')).toBeInTheDocument()
  rerender(<ChannelBadge channel="mobile" />)
  expect(screen.queryByText('ويب')).toBeNull()
})

test('kpi tile shows label and value', () => {
  render(<KpiTile label="حاضر" value={42} tone="ok" />)
  expect(screen.getByText('42')).toHaveClass('num')
})

type Row = { id: string; name: string }
const rows: Row[] = Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, name: `name ${i}` }))
const cols: ColumnDef<Row, unknown>[] = [
  selectColumn<Row>('اختيار'),
  { id: 'name', header: 'الاسم', accessorKey: 'name', enableSorting: true },
]

function TableHarness({ onPage }: { onPage: (p: number) => void }) {
  const [sort, setSort] = useState<SortState | null>(null)
  const [sel, setSel] = useState<RowSelectionState>({})
  return (
    <>
      <DataTable
        caption="test"
        columns={cols}
        data={rows}
        total={60}
        page={0}
        pageSize={25}
        sort={sort}
        onSortChange={setSort}
        onPageChange={onPage}
        onPageSizeChange={() => {}}
        rowId={(r) => r.id}
        selection={sel}
        onSelectionChange={setSel}
      />
      <output data-testid="sel">{Object.keys(sel).length}</output>
      <output data-testid="sort">{sort ? `${sort.id}:${sort.desc}` : 'none'}</output>
    </>
  )
}

test('data table: range, paging, sort cycle, selection', async () => {
  const onPage = vi.fn()
  render(<TableHarness onPage={onPage} />)
  expect(screen.getByText('عرض 1 – 25 من 60')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'رجوع' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
  expect(onPage).toHaveBeenCalledWith(1)
  const header = screen.getByRole('button', { name: 'الاسم' })
  await userEvent.click(header)
  expect(screen.getByTestId('sort')).toHaveTextContent('name:false')
  await userEvent.click(header)
  expect(screen.getByTestId('sort')).toHaveTextContent('name:true')
  expect(screen.getByRole('columnheader', { name: 'الاسم' })).toHaveAttribute('aria-sort', 'descending')
  await userEvent.click(header)
  expect(screen.getByTestId('sort')).toHaveTextContent('none')
  await userEvent.click(screen.getAllByRole('checkbox', { name: 'اختيار' })[0]!)
  expect(screen.getByTestId('sel')).toHaveTextContent('25')
})

test('data table empty and error states', () => {
  const { rerender } = render(<DataTable caption="t" columns={cols} data={[]} rowId={(r) => r.id} />)
  expect(screen.getByText('مفيش بيانات لسه')).toBeInTheDocument()
  rerender(
    <DataTable
      caption="t"
      columns={cols}
      data={[]}
      rowId={(r) => r.id}
      error={{ code: '42501', message: 'not allowed' }}
    />,
  )
  expect(screen.getByText('مالكش صلاحية هنا')).toBeInTheDocument()
})

test('confirm dialog with a required note blocks until filled', async () => {
  const onConfirm = vi.fn()
  render(<ConfirmDialog open onOpenChange={() => {}} title="رفض الطلب" note="required" onConfirm={onConfirm} />)
  const confirm = screen.getByRole('button', { name: 'تأكيد' })
  expect(confirm).toBeDisabled()
  await userEvent.type(screen.getByRole('textbox'), 'السبب')
  await userEvent.click(confirm)
  expect(onConfirm).toHaveBeenCalledWith('السبب')
})

test('error state maps the error and retries', async () => {
  const retry = vi.fn()
  render(<ErrorState error={{ code: '22023', message: 'too_many_attempts' }} onRetry={retry} />)
  expect(screen.getByText('محاولات كتير ورا بعض. استنى دقايق وحاول تاني.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'حاول تاني' }))
  expect(retry).toHaveBeenCalled()
})
