import { intlLocale } from '@/lib/format'

export type ForecastStatus = 'out' | 'order_now' | 'order_soon' | 'ok' | 'no_data'

export interface Forecast {
  itemId: string; name: string; unit: string; onHand: number; minQuantity: number; usedLast90Days: number
  dailyUse: number | null; daysLeft: number | null; suggestedOrder: number | null
  expiringQuantity: number; nearestExpiry: string | null; status: ForecastStatus
}

export const STATUSES: ForecastStatus[] = ['out', 'order_now', 'order_soon', 'ok', 'no_data']

export const formatNumber = (value: number, lang: string) => value.toLocaleString(intlLocale(lang), { maximumFractionDigits: 3 })
/** Date-only values are calendar dates: format in UTC so the day never shifts. */
export const formatDate = (value: string | null, lang: string) => (value ? new Date(value).toLocaleDateString(intlLocale(lang), { timeZone: 'UTC' }) : '—')

export type Urgency = 'out' | 'order_now' | 'order_soon'
export interface OrderGroup { status: Urgency; rows: Forecast[] }

/** Order lines grouped by urgency, most urgent first; empty groups are dropped. */
export function groupOrder(rows: Forecast[], includeSoon: boolean): OrderGroup[] {
  const statuses: Urgency[] = includeSoon ? ['out', 'order_now', 'order_soon'] : ['out', 'order_now']
  return statuses.map((status) => ({ status, rows: rows.filter((r) => r.status === status) })).filter((g) => g.rows.length > 0)
}

/** Plain text for the clipboard: a heading, then one titled block per urgency group. */
export const orderText = (heading: string, groups: OrderGroup[], title: (status: Urgency) => string, quantity: (row: Forecast) => string) =>
  [heading, ...groups.map((g) => [`${title(g.status)}:`, ...g.rows.map((r) => `- ${r.name}: ${quantity(r)}`)].join('\n'))].join('\n\n')

/** Items with batches close to expiry, soonest first. */
export const expiringItems = (rows: Forecast[]) =>
  rows.filter((r) => r.expiringQuantity > 0).sort((a, b) => (a.nearestExpiry ?? '').localeCompare(b.nearestExpiry ?? ''))

/** Calendar days from `today` to `date`, both YYYY-MM-DD. */
export const daysUntil = (date: string, today: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000)

/** True when items exist but nothing has ever arrived or been used: the next step is a receipt. */
export const awaitsFirstReceipt = (rows: Forecast[]) => rows.length > 0 && rows.every((r) => r.onHand <= 0 && r.usedLast90Days <= 0)
