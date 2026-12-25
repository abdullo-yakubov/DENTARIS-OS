import { describe, expect, it } from 'vitest'
import { CARD_MIN_PX, FULL_PX, TWO_LINES_PX, cardHeight, cardLayout } from './cardLayout'
import { LONG_WAIT_MINUTES, VERY_LONG_WAIT_MINUTES, waitLevel } from './waiting'

describe('card layout', () => {
  it('never goes below the minimum height', () => {
    expect(cardHeight(5, 2)).toBe(CARD_MIN_PX)
    expect(cardHeight(30, 2)).toBe(58)
  })
  it('switches exactly at the thresholds', () => {
    expect(cardLayout(TWO_LINES_PX - 1)).toBe('line')
    expect(cardLayout(TWO_LINES_PX)).toBe('two')
    expect(cardLayout(FULL_PX - 1)).toBe('two')
    expect(cardLayout(FULL_PX)).toBe('full')
  })
  it('maps usual durations', () => {
    expect(cardLayout(cardHeight(15, 2))).toBe('line')
    expect(cardLayout(cardHeight(30, 2))).toBe('two')
    expect(cardLayout(cardHeight(60, 2))).toBe('full')
  })
})

describe('waiting escalation', () => {
  it('rises in two calm steps', () => {
    expect(waitLevel(LONG_WAIT_MINUTES - 1)).toBe('normal')
    expect(waitLevel(LONG_WAIT_MINUTES)).toBe('long')
    expect(waitLevel(VERY_LONG_WAIT_MINUTES)).toBe('veryLong')
  })
})
