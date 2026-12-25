import type { TFunction } from 'i18next'

export type PayBasis = 'Work' | 'Payments'
/** One saved version of pay terms. A later version for the same date supersedes the earlier one, which stays in the history. */
export interface PayRule {
  effectiveFrom: string; percent: number; fixedAmount: number; basis: PayBasis; version: number; reason: string | null; createdAt: string; superseded: boolean
}
export interface PayrollEmployee { userId: string; name: string; roles: string[]; isActive: boolean; rule: PayRule | null; history: PayRule[] }
export type PayrollStatus = 'Draft' | 'Posted' | 'Reversed' | 'Discarded'
export interface RunSummary {
  id: string; periodStart: string; periodEnd: string; status: PayrollStatus; total: number; employees: number; createdAt: string; postedAt: string | null
}
export interface PayLine {
  id: string; kind: 'Work' | 'Fixed' | 'Bonus' | 'Deduction' | 'ManualWork' | 'Received' | 'Refund'; amount: number; baseAmount: number | null; percent: number | null; workCount: number | null; note: string | null
}
export interface EmployeePay { userId: string; name: string; total: number; lines: PayLine[] }
export interface PayrollRun {
  id: string; periodStart: string; periodEnd: string; status: PayrollStatus; note: string | null; calculatedAt: string
  canPost: boolean; postBlockedReason: string | null; stale: boolean
  postedAt: string | null; postedByName: string | null; closedAt: string | null; closedByName: string | null; closeReason: string | null
  total: number; warnings: { code: string; userId: string | null; name: string | null; count: number }[]; employees: EmployeePay[]
}

export interface PayAttributionLine { lineId: string; description: string; total: number; dentistId: string | null; version: number }
export interface PayAttributions {
  dentists: { id: string; name: string }[]
  invoices: { invoiceId: string; number: string; received: number; lines: PayAttributionLine[] }[]
  truncated: boolean
}

export const statusTone = { Draft: 'warning', Posted: 'success', Reversed: 'danger', Discarded: 'neutral' } as const

/** A calendar date from the server ("yyyy-MM-dd") read as a local day, not as UTC midnight. */
export const localDay = (iso: string) => `${iso}T00:00:00`

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const parseAmount = (text: string) => Number(text.trim().replace(',', '.'))

export const signed = (l: PayLine) => (l.kind === 'Deduction' || l.kind === 'Refund' ? -l.amount : l.amount)

/** Text starting like a formula is neutralised so a spreadsheet shows it instead of running it. */
const textCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`

export function toCsv(run: PayrollRun, t: TFunction): string {
  const head = ['employee', 'kind', 'base', 'percent', 'works', 'amount', 'note'].map((k) => textCell(t(`payroll.csv.${k}`)))
  const rows = run.employees.flatMap((e) => [
    ...e.lines.map((l) => [textCell(e.name), textCell(t(`payroll.kinds.${l.kind}`)), l.baseAmount?.toFixed(2) ?? '', l.percent ?? '', l.workCount ?? '', signed(l).toFixed(2), textCell(l.note ?? '')]),
    [textCell(e.name), textCell(t('payroll.total')), '', '', '', e.total.toFixed(2), ''],
  ])
  return [head, ...rows].map((r) => r.join(',')).join('\r\n')
}
