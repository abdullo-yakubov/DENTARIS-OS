import { describe, expect, it } from 'vitest'
import { ageOn, formatSize } from './format'

describe('ageOn', () => {
  it('counts full years around the birthday', () => {
    expect(ageOn('2000-12-25', '2026-12-24')).toBe(25)
    expect(ageOn('2000-12-25', '2026-12-25')).toBe(26)
  })
  it('gives nothing for a missing or future birth date', () => {
    expect(ageOn(null, '2026-12-25')).toBeNull()
    expect(ageOn('2027-01-01', '2026-12-25')).toBeNull()
  })
})

describe('formatSize', () => {
  it('localises the unit', () => {
    expect(formatSize(2048, 'en')).toMatch(/2\s?kB/)
    expect(formatSize(1_572_864, 'ru')).toMatch(/1,5\s?МБ/)
    expect(formatSize(1_572_864, 'tg')).toBe(formatSize(1_572_864, 'ru'))
  })
  it('never shows zero kilobytes', () => {
    expect(formatSize(10, 'en')).toMatch(/^1\s?kB/)
  })
})
