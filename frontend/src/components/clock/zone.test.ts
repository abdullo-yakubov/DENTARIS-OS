import { describe, expect, it } from 'vitest'
import { addDays, arcPath, dateKey, handAngles, parseHm, resolveTimeZone, timeIn, workdayArc, zoneLabel, zonedParts } from './zone'

describe('zonedParts', () => {
  it('gives the wall clock of the zone, across the date line', () => {
    expect(zonedParts('2026-12-24T21:30:15Z', 'Asia/Dushanbe')).toEqual({ year: 2026, month: 12, day: 25, weekday: 5, hour: 2, minute: 30, second: 15 })
  })
  it('reports midnight as hour 0', () => {
    expect(timeIn('2026-12-24T19:00:00Z', 'Asia/Dushanbe')).toBe('00:00')
    expect(dateKey('2026-12-24T19:00:00Z', 'Asia/Dushanbe')).toBe('2026-12-25')
  })
  it('falls back to the device zone for an unknown or missing id', () => {
    expect(resolveTimeZone('Nowhere/City')).toBeUndefined()
    expect(resolveTimeZone(null)).toBeUndefined()
    expect(resolveTimeZone('Asia/Dushanbe')).toBe('Asia/Dushanbe')
  })
})

describe('zoneLabel', () => {
  const at = Date.parse('2026-12-25T00:00:00Z')
  it('names the city in the interface language with the offset', () => {
    expect(zoneLabel('Asia/Dushanbe', 'ru', at)).toBe('Душанбе (UTC+5)')
    expect(zoneLabel('Asia/Dushanbe', 'en', at)).toBe('Dushanbe (UTC+5)')
  })
  it('falls back to the city of the id', () => {
    expect(zoneLabel('America/New_York', 'tg', at)).toBe('New York (UTC-5)')
  })
})

describe('dial geometry', () => {
  it('computes hand angles on a 12-hour dial', () => {
    expect(handAngles({ hour: 15, minute: 30, second: 30 })).toEqual({ hour: 105, minute: 183, second: 180 })
  })
  it('parses working hours and rejects nonsense', () => {
    expect(parseHm('09:00:00')).toBe(540)
    expect(parseHm('9')).toBeNull()
    expect(parseHm('10:75')).toBeNull()
  })
  it('builds the working day arc', () => {
    expect(workdayArc('09:00', '18:00')).toEqual({ from: 270, sweep: 270 })
    expect(workdayArc('08:00', '22:00')).toEqual({ from: 240, sweep: 360 })
    expect(workdayArc('18:00', '09:00')).toBeNull()
  })
  it('marks arcs over half a circle as large', () => {
    expect(arcPath(100, 100, 50, 0, 270)).toContain('0 1 1')
    expect(arcPath(100, 100, 50, 0, 90)).toContain('0 0 1')
  })
  it('shifts calendar dates over month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})
