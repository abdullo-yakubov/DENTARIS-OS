import { describe, expect, it } from 'vitest'
import { diffWords } from './diff'

const join = (segments: { text: string }[]) => segments.map((s) => s.text).join('')

describe('diffWords', () => {
  it('marks only what differs and keeps both texts intact', () => {
    const d = diffWords('pain in tooth 16', 'sharp pain in tooth 16')
    expect(d.original).toEqual([{ text: 'pain in tooth 16', changed: false }])
    expect(d.draft).toEqual([{ text: 'sharp ', changed: true }, { text: 'pain in tooth 16', changed: false }])
  })

  it('shows a replaced number on both sides', () => {
    const d = diffWords('tooth 16', 'tooth 26')
    expect(d.original.filter((s) => s.changed).map((s) => s.text)).toEqual(['16'])
    expect(d.draft.filter((s) => s.changed).map((s) => s.text)).toEqual(['26'])
  })

  it('preserves line breaks', () => {
    const before = 'a b\nc'
    const after = 'a\n\nb c d'
    const d = diffWords(before, after)
    expect(join(d.original)).toBe(before)
    expect(join(d.draft)).toBe(after)
  })

  it('handles empty input and very large input', () => {
    expect(diffWords('', '')).toEqual({ original: [], draft: [] })
    const large = 'w '.repeat(3000)
    expect(diffWords(large, large).draft).toEqual([{ text: large, changed: true }])
  })
})
