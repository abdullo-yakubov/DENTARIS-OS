import { describe, expect, it } from 'vitest'
import type { ToothEntry } from '@/lib/types'
import { chartRecords, kindCounts } from './chartRecord'
import { neighbourTooth, ROWS, shapeOf, zoneLayout } from './orientation'

const entry = (patch: Partial<ToothEntry>): ToothEntry => ({
  id: '1', tooth: 16, surfaces: 'O', kind: 'Finding', code: 'X', note: null, recordedById: 'u', recordedAt: '2026-01-01T00:00:00Z',
  sourceEntryId: null, resolvedAt: null, resolvedById: null, resolutionReason: null, ...patch,
})

describe('zoneLayout', () => {
  it('turns mesial to the midline in every quadrant', () => {
    for (const fdi of [11, 41, 51, 81]) expect(zoneLayout(fdi).right).toBe('M')
    for (const fdi of [21, 31, 61, 71]) expect(zoneLayout(fdi).left).toBe('M')
  })
  it('puts buccal outwards in each jaw', () => {
    expect(zoneLayout(16)).toMatchObject({ top: 'B', bottom: 'L', center: 'O' })
    expect(zoneLayout(36)).toMatchObject({ top: 'L', bottom: 'B', center: 'O' })
  })
})

describe('shapeOf', () => {
  it('picks a silhouette by class and arch', () => {
    expect(shapeOf(16).template).toBe('upperMolar')
    expect(shapeOf(46).template).toBe('lowerMolar')
    expect(shapeOf(14).template).toBe('upperPremolar1')
    expect(shapeOf(33).template).toBe('lowerCanine')
  })
  it('uses primary molars at positions 4 and 5 of the primary dentition', () => {
    expect(shapeOf(54).template).toBe('primaryUpperMolar')
    expect(shapeOf(85).template).toBe('primaryLowerMolar')
    expect(shapeOf(51).sy).toBeLessThan(shapeOf(11).sy)
  })
})

describe('neighbourTooth', () => {
  const rows = ROWS.permanent
  it('moves along the row and between jaws', () => {
    expect(neighbourTooth(rows, 11, 'ArrowRight')).toBe(21)
    expect(neighbourTooth(rows, 18, 'ArrowLeft')).toBe(18)
    expect(neighbourTooth(rows, 16, 'ArrowDown')).toBe(46)
    expect(neighbourTooth(rows, 46, 'ArrowUp')).toBe(16)
    expect(neighbourTooth(rows, 46, 'ArrowDown')).toBeUndefined()
    expect(neighbourTooth(rows, 36, 'End')).toBe(38)
    expect(neighbourTooth(rows, 36, 'a')).toBeUndefined()
  })
})

describe('chartRecords', () => {
  it('lets an entry in force win a surface over a resolved one', () => {
    const records = chartRecords([
      entry({ kind: 'Diagnosis', resolvedAt: '2026-02-01T00:00:00Z' }),
      entry({ id: '2', kind: 'CompletedProcedure', surfaces: 'O' }),
    ])
    expect(records.get(16)?.surfaces.O).toEqual({ kind: 'CompletedProcedure', resolved: false })
    expect(records.get(16)?.kinds).toEqual([{ kind: 'Diagnosis', resolved: true }, { kind: 'CompletedProcedure', resolved: false }])
  })
  it('filters marks by kind but keeps all entries, and counts only entries in force', () => {
    const list = [entry({}), entry({ id: '2', kind: 'Diagnosis', surfaces: 'M' })]
    const record = chartRecords(list, 'Finding').get(16)
    expect(record?.surfaces.M).toBeUndefined()
    expect(record?.entries).toHaveLength(2)
    expect(kindCounts(list, [16]).Diagnosis).toBe(1)
    expect(kindCounts(list, [11]).Diagnosis).toBe(0)
  })
})
