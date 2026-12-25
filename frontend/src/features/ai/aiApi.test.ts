import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { failureOf } from './aiApi'

describe('failureOf', () => {
  it('tells timeout from cancellation', () => {
    const aborted = new DOMException('aborted', 'AbortError')
    expect(failureOf(aborted, true)).toBe('timeout')
    expect(failureOf(aborted, false)).toBe('cancelled')
  })

  it.each([[400, 'input'], [403, 'forbidden'], [404, 'disabled'], [429, 'busy'], [503, 'unavailable'], [500, 'failed']] as const)(
    'maps HTTP %i', (status, expected) => {
      expect(failureOf(new ApiError(status, 'x'), false)).toBe(expected)
    })
})
