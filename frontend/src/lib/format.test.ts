import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatLongDate, formatMoney, formatNumber, intlLocale } from './format'

/** Intl separates groups with a non-breaking space; compare with a plain one. */
const plain = (s: string) => s.replace(/\s/g, ' ')
const day = new Date(2026, 11, 25, 14, 5)

describe('locale-correct formatting', () => {
  it('formats tg as ru and never follows the browser locale', () => {
    expect(intlLocale('tg')).toBe('ru-RU')
    expect(intlLocale('ru')).toBe('ru-RU')
    expect(intlLocale('en')).toBe('en-US')
  })

  it('formats money with two decimals', () => {
    expect(plain(formatMoney(1234567.5, 'ru'))).toBe('1 234 567,50')
    expect(plain(formatMoney(1234567.5, 'tg'))).toBe('1 234 567,50')
    expect(formatMoney(1234567.5, 'en')).toBe('1,234,567.50')
  })

  it('passes number options through', () => {
    expect(formatNumber(12.6, 'en', { maximumFractionDigits: 0 })).toBe('13')
  })

  it('formats numeric dates', () => {
    expect(formatDate(day, 'tg')).toBe('25.12.2026')
    expect(formatDate(day, 'en')).toBe('12/25/2026')
    expect(formatDateTime(day, 'ru')).toContain('14:05')
  })

  it('uses the Tajik month names with izofat', () => {
    expect(formatLongDate(day, 'tg')).toBe('25 декабри 2026')
    expect(formatLongDate(day, 'en')).toBe('December 25, 2026')
    expect(formatLongDate(day, 'ru')).toContain('декабря')
  })
})
