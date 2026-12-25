export type ReportFilter = 'asOf' | 'period' | 'groupBy' | 'months'
export type CellType = 'text' | 'int' | 'decimal' | 'money' | 'percent' | 'date' | 'heat'
export type Cell = string | number | null

export interface CatalogItem { key: string; group: string; filters: ReportFilter[] }
export interface ReportColumn { key: string; label: string; type: CellType }
export interface ReportTableData {
  key: string
  title: string
  columns: ReportColumn[]
  rows: Cell[][]
  totals: Cell[] | null
  truncated: boolean
  totalRows: number
}
export interface ReportKpi { key: string; label: string; value: number; type: CellType; previous: number | null; changePercent: number | null }
export interface ReportData {
  key: string
  title: string
  currency: string
  from: string | null
  to: string | null
  asOf: string | null
  previousFrom: string | null
  previousTo: string | null
  generatedAt: string
  kpis: ReportKpi[]
  chart: { title: string; labels: string[]; values: number[] } | null
  tables: ReportTableData[]
}
