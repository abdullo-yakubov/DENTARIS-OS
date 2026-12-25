import { describe, expect, it } from 'vitest'
import { groupPermissions, primaryRole, statSpans } from './layout'

/** Tiles per row of a six-column grid. */
const rows = (spans: number[]) => {
  const out: number[] = []
  let width = 0, tiles = 0
  for (const span of spans) {
    width += span; tiles++
    if (width >= 6) { out.push(tiles); width = 0; tiles = 0 }
  }
  if (tiles) out.push(-tiles)
  return out
}

describe('profile layout', () => {
  it('fills every row of statistics without a lonely tile', () => {
    expect(rows(statSpans(5))).toEqual([3, 2])
    for (let n = 2; n <= 9; n++) expect(rows(statSpans(n)).every((tiles) => tiles >= 2), String(n)).toBe(true)
    expect(statSpans(1)).toEqual([6])
  })

  it('picks the role that shapes the page', () => {
    expect(primaryRole(['Receptionist', 'Dentist'])).toBe('Dentist')
    expect(primaryRole(['Owner', 'Dentist'])).toBe('Owner')
    expect(primaryRole([])).toBeNull()
  })

  it('groups permissions by area', () => {
    expect(groupPermissions(['payroll.read', 'finance.read', 'users.manage'])).toEqual([
      { area: 'money', permissions: ['finance.read', 'payroll.read'] },
      { area: 'management', permissions: ['users.manage'] },
    ])
  })
})
