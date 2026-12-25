import { useFormat } from '@/lib/format'
import type { Cell, CellType } from './types'

/** Renders a server value by its declared type; the server never sends preformatted numbers or dates. */
export function useCellText() {
  const { number, money, date } = useFormat()
  return (value: Cell, type: CellType, column?: string): string => {
    if (value === null || value === '') return '—'
    if (typeof value === 'string') {
      if (type !== 'date') return value
      // "yyyy-MM-dd" is a calendar day: parse it as local time so that it never shifts by the browser's offset.
      return column === 'month' ? value.slice(0, 7) : date(`${value}T00:00`)
    }
    if (type === 'money') return money(value)
    if (type === 'percent') return `${number(value)}%`
    if (column === 'patientNumber') return String(value)
    return number(value, { maximumFractionDigits: 3 })
  }
}
