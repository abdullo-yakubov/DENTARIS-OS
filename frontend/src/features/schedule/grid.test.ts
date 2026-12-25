import { describe, expect, it } from 'vitest'
import { gridRange, overlapLanes, slotStarts, snapStart } from './grid'

const work = { start: 540, end: 1080 }

describe('grid geometry', () => {
  it('keeps working hours when visits are inside', () => {
    expect(gridRange(work, [{ start: 600, end: 630 }], 30)).toEqual(work)
  })
  it('extends by whole slots for visits outside', () => {
    expect(gridRange(work, [{ start: 525, end: 555 }, { start: 1070, end: 1100 }], 30)).toEqual({ start: 510, end: 1110 })
  })
  it('lists slot starts', () => {
    expect(slotStarts({ start: 540, end: 630 }, 30)).toEqual([540, 570, 600])
  })
  it('puts overlapping visits side by side and reuses free lanes', () => {
    const l = overlapLanes([
      { id: 'a', start: 540, end: 600 }, { id: 'b', start: 570, end: 630 }, { id: 'c', start: 600, end: 660 }, { id: 'd', start: 700, end: 730 },
    ])
    expect(l.get('a')).toEqual({ lane: 0, lanes: 2 })
    expect(l.get('b')).toEqual({ lane: 1, lanes: 2 })
    expect(l.get('c')).toEqual({ lane: 0, lanes: 2 })
    expect(l.get('d')).toEqual({ lane: 0, lanes: 1 })
  })
  it('snaps to the slot and clamps to the grid', () => {
    expect(snapStart(584, 30, work, 30)).toBe(570)
    expect(snapStart(100, 30, work, 30)).toBe(540)
    expect(snapStart(1079, 60, work, 30)).toBe(1020)
  })
})
