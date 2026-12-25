import { describe, expect, it } from 'vitest'
import { restTime, STAGE_IDS, stageAt, STAGES, stageStart, TOTAL, visualsAt, type Visuals } from './stages'

const at = (id: (typeof STAGE_IDS)[number]) => visualsAt(restTime(STAGE_IDS.indexOf(id)))

describe('education stage model', () => {
  it('covers every stage once, in order', () => {
    expect(STAGES.map((s) => s.id)).toEqual([...STAGE_IDS])
    STAGES.forEach((_, i) => {
      expect(stageAt(stageStart(i))).toEqual({ index: i, local: 0 })
      expect(stageAt(restTime(i)).index).toBe(i)
    })
    expect(stageAt(-5)).toEqual({ index: 0, local: 0 })
    expect(stageAt(TOTAL + 5)).toEqual({ index: STAGES.length - 1, local: 1 })
  })

  it('tells the story in the right order', () => {
    expect(at('healthy')).toMatchObject({ plaque: 0, stain: 0, cavity: 0, presence: 1 })
    expect(at('plaque').plaque).toBeGreaterThan(0.9)
    expect(at('tartar')).toMatchObject({ tartar: 1, gum: 1 })
    expect(at('whiteSpot').chalk).toBe(1)
    expect(at('whiteSpot').depth).toBe(0)
    expect(at('darkSpot').stain).toBeGreaterThan(0)
    expect(at('dentin').depth).toBeGreaterThan(1)
    expect(at('dentin').reveal).toBe(1)
    expect(at('pulp').depth).toBeGreaterThanOrEqual(2)
    expect(at('pulp').ache).toBe(1)
    expect(at('loss').presence).toBe(0)
    expect(at('prevention')).toMatchObject({ plaque: 0, cavity: 0, presence: 1, brush: 1 })
  })

  it('changes continuously while the tooth is visible', () => {
    let before = visualsAt(0)
    for (let t = 0.05; t <= TOTAL; t += 0.05) {
      const now = visualsAt(t)
      if (before.presence > 0.01 || now.presence > 0.01)
        for (const key of Object.keys(now) as (keyof Visuals)[]) expect(Math.abs(now[key] - before[key]), `${key} at ${t}`).toBeLessThan(0.1)
      before = now
    }
  })
})
