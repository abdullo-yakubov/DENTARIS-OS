import { describe, expect, it } from 'vitest'
import { formatDateKey, formatDateTime } from './time'

describe('schedule date labels', () => {
  it('uses Tajik names, not the Russian fallback', () => {
    expect(formatDateKey('2026-12-25', 'tg')).toBe('Ҷумъа, 25 декабри 2026')
    expect(formatDateTime('2026-12-25T04:30:00Z', 'Asia/Dushanbe', 'tg')).toBe('Ҷмъ 25 дек, 09:30')
  })
  it('follows the interface language for ru and en', () => {
    expect(formatDateKey('2026-12-25', 'ru')).toContain('пятница')
    expect(formatDateKey('2026-12-25', 'en')).toContain('Friday')
  })
})
