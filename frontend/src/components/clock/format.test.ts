import { describe, expect, it } from 'vitest'
import { longDate, shortDay, TG_WEEKDAYS, weekdayName } from './format'

describe('calendar names', () => {
  const day = { year: 2026, month: 12, day: 24 }
  it('uses the Tajik dictionary', () => {
    expect(weekdayName(day, 'tg')).toBe('Панҷшанбе')
    expect(longDate(day, 'tg')).toBe('24 декабри 2026')
    expect(shortDay(day, 'tg')).toBe('Пшб 24')
    expect(TG_WEEKDAYS).toHaveLength(7)
  })
  it('uses Intl for English and Russian', () => {
    expect(weekdayName(day, 'en')).toBe('Thursday')
    expect(weekdayName(day, 'ru')).toBe('Четверг')
    expect(longDate(day, 'en')).toContain('December')
  })
})
