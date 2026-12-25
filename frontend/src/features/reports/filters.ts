import type { ReportFilter } from './types'

export const FILTER_PARAMS: Record<ReportFilter, string[]> = {
  asOf: ['asOf'],
  period: ['from', 'to'],
  groupBy: ['groupBy'],
  months: ['months'],
}

export const QUICK_PERIODS = ['today', 'last7', 'last30', 'thisMonth', 'lastMonth', 'thisQuarter', 'thisYear'] as const
export type QuickPeriod = (typeof QUICK_PERIODS)[number]

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Today's calendar date in a time zone, as a local Date: near midnight the browser may already be on another day. */
export function todayIn(timeZone: string, now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now)
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return new Date(part('year'), part('month') - 1, part('day'))
}

/** Calendar arithmetic only; the server interprets the dates as days of the clinic time zone. */
export function quickRange(period: QuickPeriod, today: Date): { from: string; to: string } {
  const y = today.getFullYear()
  const m = today.getMonth()
  const d = today.getDate()
  const range = (from: Date, to: Date = today) => ({ from: iso(from), to: iso(to) })
  switch (period) {
    case 'today': return range(today)
    case 'last7': return range(new Date(y, m, d - 6))
    case 'last30': return range(new Date(y, m, d - 29))
    case 'thisMonth': return range(new Date(y, m, 1))
    case 'lastMonth': return range(new Date(y, m - 1, 1), new Date(y, m, 0))
    case 'thisQuarter': return range(new Date(y, m - (m % 3), 1))
    case 'thisYear': return range(new Date(y, 0, 1))
  }
}

/** Saved filter sets hold only dates and options, never patient data. */
export interface Preset { name: string; query: string }
const storageKey = (report: string) => `dentalis.reports.presets.${report}`

export function loadPresets(report: string): Preset[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey(report)) ?? '[]')
    return Array.isArray(value)
      ? value.filter((p): p is Preset => typeof (p as Preset | null)?.name === 'string' && typeof (p as Preset).query === 'string')
      : []
  } catch {
    return []
  }
}

export function storePresets(report: string, presets: Preset[]) {
  localStorage.setItem(storageKey(report), JSON.stringify(presets.slice(0, 10)))
}
