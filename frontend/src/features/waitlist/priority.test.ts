import { describe, expect, it } from 'vitest'
import { waitFlags } from './priority'

const now = Date.parse('2026-12-25T12:00:00Z')
const flags = (preferredTo: string | null, createdAt = '2026-12-25T08:00:00Z') => waitFlags({ preferredTo, createdAt }, '2026-12-25', now)

describe('waitFlags', () => {
  it('is quiet for a fresh entry without dates', () => expect(flags(null)).toEqual([]))
  it('marks a window that ends within three days, today included', () => {
    expect(flags('2026-12-25')).toEqual(['closing'])
    expect(flags('2026-12-28')).toEqual(['closing'])
    expect(flags('2026-12-29')).toEqual([])
  })
  it('marks a window that already passed', () => expect(flags('2026-12-24')).toEqual(['ended']))
  it('marks two weeks in the queue', () => expect(flags(null, '2026-12-11T12:00:00Z')).toEqual(['long']))
})
