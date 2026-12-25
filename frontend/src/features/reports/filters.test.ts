import { describe, expect, it } from 'vitest'
import { quickRange, todayIn } from './filters'

describe('report periods', () => {
  it('uses the calendar day of the clinic, not of the browser', () => {
    // 20:30 UTC on 31 December is already 1 January in Dushanbe.
    const now = new Date('2026-12-31T20:30:00Z')
    expect(quickRange('today', todayIn('Asia/Dushanbe', now))).toEqual({ from: '2027-01-01', to: '2027-01-01' })
    expect(quickRange('today', todayIn('America/New_York', now))).toEqual({ from: '2026-12-31', to: '2026-12-31' })
  })

  it('crosses month and year borders', () => {
    const today = new Date(2027, 0, 3)
    expect(quickRange('last7', today)).toEqual({ from: '2026-12-28', to: '2027-01-03' })
    expect(quickRange('lastMonth', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(quickRange('thisQuarter', new Date(2027, 4, 9))).toEqual({ from: '2027-04-01', to: '2027-05-09' })
  })
})
