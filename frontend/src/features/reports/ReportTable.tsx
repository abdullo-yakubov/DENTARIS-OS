import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from '@/components/icons'
import { Card, EmptyState } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'
import { useCellText } from './cells'
import type { Cell, CellType, ReportTableData } from './types'

const numeric = (type: CellType) => type !== 'text' && type !== 'date'

function compare(a: Cell, b: Cell): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b))
}

export function ReportTable({ table }: { table: ReportTableData }) {
  const { t } = useTranslation()
  const text = useCellText()
  const [sort, setSort] = useState<{ column: number; desc: boolean } | null>(null)

  const rows = useMemo(() => {
    if (!sort) return table.rows
    return [...table.rows].sort((x, y) => {
      const a = x[sort.column] ?? null
      const b = y[sort.column] ?? null
      // Missing values stay at the bottom in both directions.
      if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
      return sort.desc ? compare(b, a) : compare(a, b)
    })
  }, [table.rows, sort])

  const heatMax = useMemo(() => Math.max(1, ...table.rows.flatMap((row) =>
    row.map((v, i) => (table.columns[i]?.type === 'heat' && typeof v === 'number' ? v : 0)))), [table])

  const toggle = (column: number) =>
    setSort((s) => (s?.column !== column ? { column, desc: false } : s.desc ? null : { column, desc: true }))

  return (
    <Card className="overflow-hidden">
      <h2 className="px-4 pt-4 text-base font-semibold">{table.title}</h2>
      {table.truncated && (
        <p role="status" className="mx-4 mt-2 rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning">
          {t('reports.truncated', { shown: table.rows.length, total: table.totalRows })}
        </p>
      )}
      {table.rows.length === 0 ? (
        <EmptyState title={t('reports.emptyTitle')} hint={t('reports.emptyHint')} />
      ) : (
        <div className="report-scroll mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line">
                {table.columns.map((c, i) => (
                  <th key={c.key} scope="col" aria-sort={sort?.column === i ? (sort.desc ? 'descending' : 'ascending') : undefined}
                    className={cn('whitespace-nowrap font-medium text-muted', numeric(c.type) ? 'text-right' : 'text-left')}>
                    <button type="button" onClick={() => toggle(i)}
                      className={cn('inline-flex min-h-11 w-full items-center gap-1 px-3 hover:text-fg', numeric(c.type) && 'justify-end')}>
                      {c.label}
                      {sort?.column === i && <ChevronDown aria-hidden size={14} className={cn('print:hidden', !sort.desc && 'rotate-180')} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className="border-b border-line/60 hover:bg-surface-2">
                  {table.columns.map((c, i) => {
                    const value = row[i] ?? null
                    const heat = c.type === 'heat' && typeof value === 'number' && value > 0 ? value / heatMax : 0
                    return (
                      <td key={c.key} className={cn('px-3 py-2', numeric(c.type) && 'text-right tabular-nums', heat > 0 && 'report-heat')}
                        style={heat > 0 ? { backgroundColor: `color-mix(in srgb, var(--brand) ${Math.round(12 + heat * 48)}%, transparent)` } : undefined}>
                        {text(value, c.type, c.key)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            {table.totals && (
              <tfoot>
                <tr className="border-t-2 border-line font-semibold">
                  {table.columns.map((c, i) => {
                    const value = table.totals?.[i] ?? null
                    return (
                      <td key={c.key} className={cn('px-3 py-2', numeric(c.type) && 'text-right tabular-nums')}>
                        {value === null ? (i === 0 ? t('reports.total') : '') : text(value, c.type, c.key)}
                      </td>
                    )
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Card>
  )
}
