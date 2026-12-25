import { describe, expect, it } from 'vitest'
import { occlusalShape, occlusalTransform, surfaceLetter, zonesOf } from './occlusal'
import { ROWS, zoneLayout } from './orientation'

const allTeeth = Object.values(ROWS).flatMap((r) => [...r.upper, ...r.lower])

describe('occlusal view', () => {
  it('has five distinct surfaces for every tooth, placed by zoneLayout', () => {
    for (const fdi of allTeeth) {
      const zones = zonesOf(fdi)
      expect(new Set(zones.map((z) => z.surface)).size).toBe(5)
      for (const z of zones) expect(z.surface).toBe(zoneLayout(fdi)[z.side])
      expect(occlusalShape(fdi).outline).toMatch(/Z$/)
    }
  })
  it('mirrors the outline for the left side and the lower jaw', () => {
    expect(occlusalTransform(16)).toContain('scale(1 1)')
    expect(occlusalTransform(26)).toContain('scale(-1 1)')
    expect(occlusalTransform(46)).toContain('scale(1 -1)')
    expect(occlusalTransform(36)).toContain('scale(-1 -1)')
  })
  it('names incisal and palatal surfaces with letters the server accepts', () => {
    expect(surfaceLetter(11, 'O')).toBe('I')
    expect(surfaceLetter(16, 'O')).toBe('O')
    expect(surfaceLetter(16, 'L')).toBe('P')
    expect(surfaceLetter(36, 'L')).toBe('L')
  })
})
