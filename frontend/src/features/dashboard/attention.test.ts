import { describe, expect, it } from 'vitest'
import { buildAttention } from './attention'
import { dayPart, nextVisits, waitedMinutes, type Reminder, type ScheduleVisit, type StockForecast } from './schedule'

const now = Date.parse('2026-12-24T08:00:00Z')
const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString()

const visit = (id: string, patch: Partial<ScheduleVisit>): ScheduleVisit => ({
  id, patientId: `p-${id}`, patientName: id, phone: null, dentistId: 'd', dentistName: 'D', chairId: null, chairName: null,
  startsAt: at(0), endsAt: at(30), status: 'Scheduled', reason: null, arrivedAt: null, startedAt: null, completedAt: null,
  waitMinutes: null, previousNoShows: 0, ...patch,
})
const reminder = (id: string, minutes: number, status = 'Scheduled'): Reminder => ({ appointmentId: id, patientId: `p-${id}`, patientName: id, phone: null, dentistName: 'D', startsAt: at(minutes), status })
const item = (itemId: string, status: StockForecast['status']): StockForecast => ({ itemId, name: itemId, unit: 'pcs', onHand: 0, daysLeft: null, suggestedOrder: null, status })

describe('buildAttention', () => {
  it('lists only waits from the threshold up, longest first', () => {
    const visits = [
      visit('short', { status: 'Arrived', arrivedAt: at(-14) }),
      visit('long', { status: 'Arrived', arrivedAt: at(-15) }),
      visit('longer', { status: 'Arrived', arrivedAt: at(-40) }),
      visit('started', { status: 'InProgress', arrivedAt: at(-60) }),
    ]
    expect(buildAttention({ now, visits }).map((i) => i.key)).toEqual(['wait-longer', 'wait-long'])
  })
  it('keeps unconfirmed visits of the next 24 hours only', () => {
    const reminders = [reminder('later', 25 * 60), reminder('ok', 60, 'Confirmed'), reminder('b', 120), reminder('a', 60), reminder('past', -5)]
    expect(buildAttention({ now, reminders }).map((i) => i.key)).toEqual(['confirm-a', 'confirm-b'])
  })
  it('orders by urgency and summarises the waitlist', () => {
    const items = buildAttention({
      now,
      reminders: [reminder('r', 60)],
      forecast: [item('soon', 'order_soon'), item('fine', 'ok'), item('none', 'no_data'), item('gone', 'out'), item('now', 'order_now')],
      waitlist: [{ id: '1', status: 'Waiting' }, { id: '2', status: 'Waiting' }, { id: '3', status: 'Booked' }],
    })
    expect(items.map((i) => i.key)).toEqual(['stock-gone', 'confirm-r', 'stock-now', 'stock-soon', 'waitlist'])
    expect(items.at(-1)).toMatchObject({ count: 2, to: '/waitlist' })
  })
  it('is empty without sources', () => {
    expect(buildAttention({ now })).toEqual([])
  })
})

describe('schedule selectors', () => {
  it('computes the running wait and falls back to the server value', () => {
    expect(waitedMinutes({ arrivedAt: at(-7), waitMinutes: 1 }, now)).toBe(7)
    expect(waitedMinutes({ arrivedAt: null, waitMinutes: 3 }, now)).toBe(3)
  })
  it('returns upcoming visits in time order', () => {
    const visits = [visit('b', { startsAt: at(60), endsAt: at(90) }), visit('over', { startsAt: at(-60), endsAt: at(-30) }), visit('a', { status: 'Confirmed' }), visit('done', { status: 'Completed' })]
    expect(nextVisits(visits, now).map((v) => v.id)).toEqual(['a', 'b'])
  })
  it('splits the day for the greeting', () => {
    expect([dayPart(4), dayPart(5), dayPart(12), dayPart(18), dayPart(23)]).toEqual(['night', 'morning', 'day', 'evening', 'night'])
  })
})
