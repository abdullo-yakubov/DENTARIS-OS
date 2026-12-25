import { describe, expect, it } from 'vitest'
import { P } from '@/lib/auth'
import { pickTab, stepTab, visibleTabs } from './tabs'

const only = (...granted: string[]) => (p: string) => granted.includes(p)

describe('patient tabs', () => {
  it('hides clinical tabs without clinical.read', () => {
    expect(visibleTabs(only(P.patientsRead, P.financeRead))).toEqual(['overview', 'documents', 'finance'])
    expect(visibleTabs(only(P.clinicalRead))).toEqual(['overview', 'teeth', 'records', 'specialty'])
  })
  it('does not open a forbidden or unknown tab from the address', () => {
    const tabs = visibleTabs(only(P.patientsRead))
    expect(pickTab('records', tabs)).toBe('overview')
    expect(pickTab('nonsense', tabs)).toBe('overview')
    expect(pickTab('documents', tabs)).toBe('documents')
  })
  it('wraps with the arrow keys and jumps with Home and End', () => {
    const tabs = visibleTabs(only(P.clinicalRead))
    expect(stepTab('ArrowLeft', 'overview', tabs)).toBe('specialty')
    expect(stepTab('ArrowRight', 'specialty', tabs)).toBe('overview')
    expect(stepTab('End', 'overview', tabs)).toBe('specialty')
    expect(stepTab('Enter', 'overview', tabs)).toBeNull()
  })
})
