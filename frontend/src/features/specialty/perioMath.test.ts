import { describe, expect, it } from 'vitest'
import { advance, displaySites, entryPath, parseValue, setMissing, toChart, toPayload, totals } from './perioMath'

describe('perio chart logic', () => {
  it('matches the server arithmetic', () => {
    const chart = toChart([])
    const tooth = chart[16]!
    tooth.sites[0] = { depth: 4, recession: 1, bleeding: true, plaque: false, suppuration: false }
    tooth.sites[1] = { depth: 6, recession: 0, bleeding: false, plaque: true, suppuration: false }
    tooth.sites[2] = { depth: 2, recession: 0, bleeding: false, plaque: false, suppuration: true }
    const t = totals(toPayload(chart))
    expect(t.sitesProbed).toBe(3)
    expect(t.bleedingPercent).toBe(33.3)
    expect(t.meanDepth).toBe(4)
    expect(t.meanAttachmentLevel).toBe(4.3)
    expect(t.sitesDepth4).toBe(2)
    expect(t.sitesDepth6).toBe(1)
  })

  it('sends only teeth that carry information and clears a missing tooth', () => {
    const chart = toChart([])
    expect(toPayload(chart)).toEqual([])
    chart[11] = setMissing(chart[11]!, true)
    expect(toPayload(chart).map((t) => t.tooth)).toEqual([11])
  })

  it('draws distal first on the viewer\'s left', () => {
    expect(displaySites(18, 'buccal')).toEqual([2, 1, 0])
    expect(displaySites(28, 'lingual')).toEqual([3, 4, 5])
  })

  it('advances along the path, skips missing teeth and alternates fields when both are entered', () => {
    const chart = toChart([])
    chart[17] = setMissing(chart[17]!, true)
    const path = entryPath('surface', chart)
    expect(path).toHaveLength(31 * 6)
    expect(advance(path, { tooth: 18, site: 0, field: 'depth' }, false)).toEqual({ tooth: 16, site: 2, field: 'depth' })
    expect(advance(path, { tooth: 18, site: 2, field: 'depth' }, true)).toEqual({ tooth: 18, site: 2, field: 'recession' })
    expect(advance(path, { tooth: 18, site: 2, field: 'recession' }, true)).toEqual({ tooth: 18, site: 1, field: 'depth' })
  })

  it('accepts only values inside the field range', () => {
    expect(parseValue('15', 'depth')).toBe(15)
    expect(parseValue('16', 'depth')).toBeNull()
    expect(parseValue('-2', 'depth')).toBeNull()
    expect(parseValue('-2', 'recession')).toBe(-2)
    expect(parseValue('', 'recession')).toBeNull()
  })
})
