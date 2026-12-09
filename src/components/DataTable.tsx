import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import { Select } from '@/components/Select'
import { EmptyState, ErrorState, Skeleton } from '@/components/States'
import { formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'

export interface SortState {
  id: string
  desc: boolean
}

export const PAGE_SIZES = [25, 50, 100] as const

/** Server-side table: the caller fetches the page; this renders headers, sort, selection, pagination, states. */
export function DataTable<T>({
  columns,
  data,
  total,
  page,
  pageSize,
  sort,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  loading,
  error,
  onRetry,
  rowId,
  selection,
  onSelectionChange,
  canSelect,
  onRowClick,
  caption,
  empty,
}: {
  columns: ColumnDef<T, unknown>[]
  data: T[]
  total?: number
  page?: number
  pageSize?: number
  sort?: SortState | null
  onPageChange?: (p: number) => void
  onPageSizeChange?: (n: number) => void
  onSortChange?: (s: SortState | null) => void
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  rowId: (row: T) => string
  selection?: RowSelectionState
  onSelectionChange?: (s: RowSelectionState) => void
  /** Which rows may be selected (default: all, when selection is on). */
  canSelect?: (row: T) => boolean
  onRowClick?: (row: T) => void
  caption: string
  empty?: React.ReactNode
}) {
  const { t } = useTranslation()
  const { lang } = usePreferences()
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table v8 is not compiler-memoizable; fine here
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    getRowId: rowId,
    enableRowSelection: onSelectionChange ? (canSelect ? (r) => canSelect(r.original) : true) : false,
    state: { rowSelection: selection ?? {} },
    onRowSelectionChange: (u) => onSelectionChange?.(typeof u === 'function' ? u(selection ?? {}) : u),
  })
  const paged = total !== undefined && page !== undefined && pageSize !== undefined
  const from = paged ? (total === 0 ? 0 : page * pageSize + 1) : 0
  const to = paged ? Math.min(total, (page + 1) * pageSize) : 0
  const lastPage = paged ? Math.max(0, Math.ceil(total / pageSize) - 1) : 0
  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight

  return (
    <div className="rounded-card border-bd bg-surface flex min-w-0 flex-col border">
      {/* relative: keeps absolutely positioned (sr-only) cells inside the scroll box, so wide tables never widen the page */}
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-bd bg-sunken/60 border-b">
                {hg.headers.map((h) => {
                  const sortable = h.column.columnDef.enableSorting && onSortChange
                  const active = sort?.id === h.column.id
                  return (
                    <th
                      key={h.id}
                      scope="col"
                      aria-sort={active ? (sort?.desc ? 'descending' : 'ascending') : undefined}
                      className="text-tx2 h-11 px-4 text-start text-[13px] font-medium whitespace-nowrap"
                    >
                      {sortable ? (
                        <button
                          type="button"
                          className="hover:text-tx inline-flex items-center gap-1"
                          onClick={() =>
                            onSortChange(
                              active
                                ? sort?.desc
                                  ? null
                                  : { id: h.column.id, desc: true }
                                : { id: h.column.id, desc: false },
                            )
                          }
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {active &&
                            (sort?.desc ? (
                              <ArrowDown className="size-3.5" aria-hidden />
                            ) : (
                              <ArrowUp className="size-3.5" aria-hidden />
                            ))}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }, (_, i) => (
                  <tr key={i} className="border-bd border-b last:border-0">
                    {columns.map((_c, j) => (
                      <td key={j} className="px-4 py-3">
                        <Skeleton className="h-5" />
                      </td>
                    ))}
                  </tr>
                ))
              : table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    data-state={row.getIsSelected() ? 'selected' : undefined}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    className={cn(
                      'border-bd data-[state=selected]:bg-tint/50 border-b last:border-0',
                      onRowClick && 'hover:bg-sunken/50 cursor-pointer',
                    )}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3 align-middle">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && error ? <ErrorState error={error} onRetry={onRetry} /> : null}
      {!loading && !error && data.length === 0 ? (empty ?? <EmptyState />) : null}
      {paged && total > 0 && (
        <div className="border-bd text-tx2 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-[13px]">
          <span>
            {t('commonShowingRange', {
              from: formatNumber(from, lang),
              to: formatNumber(to, lang),
              total: formatNumber(total, lang),
            })}
          </span>
          <div className="flex items-center gap-3">
            {onPageSizeChange && (
              <label className="flex items-center gap-2">
                {t('commonRowsPerPage')}
                <Select value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))} className="h-9">
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <div className="flex gap-1">
              <button
                type="button"
                aria-label={t('commonBack')}
                disabled={page <= 0}
                onClick={() => onPageChange?.(page - 1)}
                className="rounded-control border-bd grid size-9 place-items-center border disabled:opacity-40"
              >
                <Prev className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label={t('commonNext')}
                disabled={page >= lastPage}
                onClick={() => onPageChange?.(page + 1)}
                className="rounded-control border-bd grid size-9 place-items-center border disabled:opacity-40"
              >
                <Next className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Header checkbox / row checkbox columns for bulk actions. */
export function selectColumn<T>(label: string): ColumnDef<T, unknown> {
  return {
    id: '_select',
    header: ({ table }) => (
      <input
        type="checkbox"
        aria-label={label}
        className="size-4 accent-[var(--br)]"
        checked={table.getIsAllRowsSelected()}
        ref={(el) => {
          if (el) el.indeterminate = table.getIsSomeRowsSelected()
        }}
        onChange={table.getToggleAllRowsSelectedHandler()}
      />
    ),
    cell: ({ row }) => (
      <input
        type="checkbox"
        aria-label={label}
        className="size-4 accent-[var(--br)]"
        checked={row.getIsSelected()}
        disabled={!row.getCanSelect()}
        onClick={(e) => e.stopPropagation()}
        onChange={row.getToggleSelectedHandler()}
      />
    ),
  }
}
