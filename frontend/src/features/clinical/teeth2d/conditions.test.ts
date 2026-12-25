import { describe, expect, it } from 'vitest'
import type { ToothEntry } from '@/lib/types'
import { chartRecords } from './chartRecord'
import { conditionOf, conditionsOf, typeOfCode } from './conditions'

const entry = (patch: Partial<ToothEntry>): ToothEntry => ({
  id: '1', tooth: 16, surfaces: 'O', kind: 'Finding', code: 'caries', note: null, recordedById: 'u', recordedAt: '2026-01-01T00:00:00Z',
  sourceEntryId: null, resolvedAt: null, resolvedById: null, resolutionReason: null, ...patch,
})

describe('typeOfCode', () => {
  it('accepts only the whole code', () => {
    expect(typeOfCode(' Caries ')).toBe('caries')
    expect(typeOfCode('K02.1')).toBe('caries')
    expect(typeOfCode('root canal')).toBe('rootCanal')
    expect(typeOfCode('no caries')).toBeUndefined()
    expect(typeOfCode('crown fracture')).toBeUndefined()
    expect(typeOfCode('K08.1')).toBeUndefined()
  })
})

describe('conditionOf', () => {
  it('keeps planned apart from existing', () => {
    expect(conditionOf(entry({ kind: 'PlannedProcedure', code: 'crown' }))).toMatchObject({ type: 'crown', planned: true })
    expect(conditionOf(entry({ kind: 'ExistingRestoration', code: 'crown' }))).toMatchObject({ type: 'crown', planned: false })
    expect(conditionOf(entry({ kind: 'Diagnosis', code: 'crown' }))).toBeUndefined()
  })
  it('never shows a lesion for a procedure', () => {
    expect(conditionOf(entry({ kind: 'CompletedProcedure' }))).toBeUndefined()
    expect(conditionOf(entry({ kind: 'PlannedProcedure' }))).toBeUndefined()
  })
  it('shows a tooth as missing only after the extraction', () => {
    expect(conditionOf(entry({ kind: 'PlannedProcedure', code: 'extraction' }))).toMatchObject({ type: 'extraction', planned: true })
    expect(conditionOf(entry({ kind: 'CompletedProcedure', code: 'extraction' }))).toMatchObject({ type: 'missing', planned: false })
  })
})

describe('conditionsOf', () => {
  it('merges surfaces of the same condition', () => {
    expect(conditionsOf([entry({}), entry({ id: '2', surfaces: 'M' })])).toEqual([{ type: 'caries', planned: false, surfaces: ['O', 'M'] }])
  })
  it('draws nothing for resolved entries', () => {
    expect(chartRecords([entry({ resolvedAt: '2026-02-01T00:00:00Z' })]).get(16)?.conditions).toEqual([])
  })
})
