import { describe, expect, it } from 'vitest'
import { isCancellable, isMovable, nextStatus, statusTargets } from './status'
import { waitingMinutes } from './waiting'

describe('status transitions', () => {
  it('walks the visit forward one step at a time', () => {
    expect(nextStatus('Scheduled')).toBe('Confirmed')
    expect(nextStatus('Confirmed')).toBe('Arrived')
    expect(nextStatus('Arrived')).toBe('InProgress')
    expect(nextStatus('InProgress')).toBe('Completed')
    expect(nextStatus('Completed')).toBeUndefined()
    expect(nextStatus('NoShow')).toBeUndefined()
  })
  it('moves only visits that have not started', () => {
    expect(isMovable('Scheduled')).toBe(true)
    expect(isMovable('Confirmed')).toBe(true)
    expect(isMovable('Arrived')).toBe(false)
  })
  it('offers nothing for closed visits', () => {
    for (const s of ['Completed', 'Cancelled', 'NoShow'] as const) {
      expect(statusTargets(s)).toEqual([])
      expect(isCancellable(s)).toBe(false)
    }
  })
})

describe('waiting time', () => {
  const now = Date.parse('2026-12-24T10:00:00Z')
  it('counts from arrival while waiting', () => {
    expect(waitingMinutes({ status: 'Arrived', arrivedAt: '2026-12-24T09:40:30Z', waitMinutes: 3 }, now)).toBe(19)
  })
  it('keeps the recorded value afterwards', () => {
    expect(waitingMinutes({ status: 'Completed', arrivedAt: '2026-12-24T09:00:00Z', waitMinutes: 7 }, now)).toBe(7)
  })
})
