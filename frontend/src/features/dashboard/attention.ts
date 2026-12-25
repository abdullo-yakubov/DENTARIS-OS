import { waitedMinutes, type Reminder, type ScheduleVisit, type StockForecast, type WaitEntry } from './schedule'

/** A patient waiting this long after arrival is listed under "needs attention". */
export const LONG_WAIT_MINUTES = 15
export const UNCONFIRMED_HOURS = 24

export type AttentionItem =
  | { kind: 'longWait'; key: string; name: string; minutes: number; to: string }
  | { kind: 'unconfirmed'; key: string; name: string; startsAt: string; phone: string | null; to: string }
  | { kind: 'stock'; key: string; name: string; unit: string; status: 'out' | 'order_now' | 'order_soon'; daysLeft: number | null; suggestedOrder: number | null; to: string }
  | { kind: 'waitlist'; key: string; count: number; to: string }

/** A missing source (no permission, still loading or failed) is left undefined and contributes nothing. */
export interface AttentionSources {
  now: number
  visits?: ScheduleVisit[] | undefined
  reminders?: Reminder[] | undefined
  forecast?: StockForecast[] | undefined
  waitlist?: WaitEntry[] | undefined
}

/** Most urgent first: long waits, empty stock, unconfirmed visits, items to order, waitlist. */
export function buildAttention({ now, visits = [], reminders = [], forecast = [], waitlist = [] }: AttentionSources): AttentionItem[] {
  const waits = visits
    .filter((v) => v.status === 'Arrived')
    .map((v) => ({ kind: 'longWait' as const, key: `wait-${v.id}`, name: v.patientName, minutes: waitedMinutes(v, now), to: `/patients/${v.patientId}` }))
    .filter((w) => w.minutes >= LONG_WAIT_MINUTES)
    .sort((a, b) => b.minutes - a.minutes)

  const until = now + UNCONFIRMED_HOURS * 3_600_000
  const unconfirmed = reminders
    .filter((r) => r.status === 'Scheduled' && Date.parse(r.startsAt) > now && Date.parse(r.startsAt) <= until)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((r) => ({ kind: 'unconfirmed' as const, key: `confirm-${r.appointmentId}`, name: r.patientName, startsAt: r.startsAt, phone: r.phone, to: `/patients/${r.patientId}` }))

  const stock = (status: 'out' | 'order_now' | 'order_soon') => forecast
    .filter((f) => f.status === status)
    .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity))
    .map((f) => ({ kind: 'stock' as const, key: `stock-${f.itemId}`, name: f.name, unit: f.unit, status, daysLeft: f.daysLeft, suggestedOrder: f.suggestedOrder, to: '/inventory' }))

  const waiting = waitlist.filter((w) => w.status === 'Waiting').length

  return [
    ...waits,
    ...stock('out'),
    ...unconfirmed,
    ...stock('order_now'),
    ...stock('order_soon'),
    ...(waiting > 0 ? [{ kind: 'waitlist' as const, key: 'waitlist', count: waiting, to: '/waitlist' }] : []),
  ]
}
