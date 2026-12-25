import { describe, expect, it } from 'vitest'
import { addDays, diffDays, isKnownZone, minutesFrom, parseHHMM, todayKey, toHHMM, zonedParts, zonedToUtc } from './time'

describe('clinic time zone', () => {
  it('converts wall-clock time to UTC and back', () => {
    const iso = zonedToUtc('2026-12-24', 9 * 60 + 30, 'Asia/Dushanbe')
    expect(iso).toBe('2026-12-24T04:30:00.000Z')
    expect(zonedParts(iso, 'Asia/Dushanbe')).toEqual({ date: '2026-12-24', minutes: 570 })
  })
  it('uses the offset valid on that date', () => {
    expect(zonedToUtc('2026-01-15', 600, 'Europe/Berlin')).toBe('2026-01-15T09:00:00.000Z')
    expect(zonedToUtc('2026-07-15', 600, 'Europe/Berlin')).toBe('2026-07-15T08:00:00.000Z')
  })
  it('takes the calendar day from the zone, not from UTC', () => {
    expect(todayKey('Asia/Dushanbe', Date.parse('2026-12-24T20:00:00Z'))).toBe('2026-12-25')
    expect(minutesFrom('2026-12-24', '2026-12-24T20:00:00Z', 'Asia/Dushanbe')).toBe(1500)
  })
  it('does date and clock arithmetic', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(diffDays('2027-01-01', '2026-12-30')).toBe(2)
    expect(toHHMM(parseHHMM('08:05'))).toBe('08:05')
  })
  it('detects unknown zones', () => {
    expect(isKnownZone('Asia/Dushanbe')).toBe(true)
    expect(isKnownZone('Nowhere/City')).toBe(false)
  })
})
