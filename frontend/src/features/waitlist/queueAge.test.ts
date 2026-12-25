import { describe, expect, it } from 'vitest'
import { queueAge } from './queueAge'

describe('queueAge', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  it('uses hours during the first day', () => expect(queueAge('2026-12-24T09:30:00Z', now)).toEqual({ unit: 'hours', n: 2 }))
  it('uses whole days afterwards', () => expect(queueAge('2026-12-21T11:00:00Z', now)).toEqual({ unit: 'days', n: 3 }))
  it('never goes negative', () => expect(queueAge('2026-12-24T13:00:00Z', now)).toEqual({ unit: 'hours', n: 0 }))
})
