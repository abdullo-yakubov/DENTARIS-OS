import { ROWS } from '@/features/clinical/teeth2d/orientation'
import type { PerioSite, PerioTooth, PerioTotals } from './types'

export const UPPER = ROWS.permanent.upper
export const LOWER = ROWS.permanent.lower
export const SITE_CODES = ['MB', 'B', 'DB', 'ML', 'L', 'DL'] as const

export type Surface = 'buccal' | 'lingual'
export type Field = 'depth' | 'recession'
export type PathMode = 'surface' | 'tooth'
export type Flag = 'bleeding' | 'plaque' | 'suppuration'
export type Chart = Record<number, PerioTooth>
export interface Position { tooth: number; site: number }

export const LIMITS: Record<Field, [number, number]> = { depth: [0, 15], recession: [-10, 15] }

export const isMultiRooted = (tooth: number) => tooth % 10 >= 6 || tooth === 14 || tooth === 24

/** Quadrants 1 and 4 are drawn on the viewer's left, so their distal site comes first. */
export function displaySites(tooth: number, surface: Surface): number[] {
  const viewerLeft = [1, 4].includes(Math.floor(tooth / 10))
  const sites = surface === 'buccal' ? [0, 1, 2] : [3, 4, 5]
  return viewerLeft ? sites.reverse() : sites
}

export const surfaceOf = (site: number): Surface => (site < 3 ? 'buccal' : 'lingual')

const emptySite = (): PerioSite => ({ depth: null, recession: null, bleeding: false, plaque: false, suppuration: false })

export const emptyTooth = (tooth: number): PerioTooth => ({
  tooth, missing: false, implant: false, mobility: null, furcation: null, sites: Array.from({ length: 6 }, emptySite),
})

export function toChart(teeth: PerioTooth[]): Chart {
  const chart: Chart = {}
  for (const t of [...UPPER, ...LOWER]) chart[t] = emptyTooth(t)
  for (const t of teeth) chart[t.tooth] = t
  return chart
}

const hasData = (t: PerioTooth) =>
  t.missing || t.implant || t.mobility !== null || t.furcation !== null ||
  t.sites.some((s) => s.depth !== null || s.recession !== null || s.bleeding || s.plaque || s.suppuration)

/** Only teeth that carry information are sent and stored. */
export const toPayload = (chart: Chart): PerioTooth[] =>
  Object.values(chart).filter(hasData).sort((a, b) => a.tooth - b.tooth)

/** Marks a tooth missing or present; a missing tooth keeps no measurements. */
export function setMissing(tooth: PerioTooth, missing: boolean): PerioTooth {
  return missing ? { ...emptyTooth(tooth.tooth), missing: true } : { ...tooth, missing: false }
}

export const attachmentLevel = (s: PerioSite) =>
  s.depth === null || s.recession === null ? null : s.depth + s.recession

/** Half away from zero, as the server rounds. */
const round1 = (v: number) => (Math.sign(v) * Math.round(Math.abs(v) * 10 + Number.EPSILON)) / 10
const ratio = (sum: number, count: number) => (count === 0 ? null : round1(sum / count))

/** Live preview of the server's PerioCalculator; saved values always come from the server. */
export function totals(teeth: PerioTooth[]): PerioTotals {
  const present = teeth.filter((t) => !t.missing)
  const probed = present.flatMap((t) => t.sites).filter((s) => s.depth !== null)
  const levels = probed.map(attachmentLevel).filter((v): v is number => v !== null)
  const count = (f: (s: PerioSite) => boolean) => probed.filter(f).length
  const bleedingSites = count((s) => s.bleeding)
  const plaqueSites = count((s) => s.plaque)
  return {
    teethPresent: present.filter((t) => t.sites.some((s) => s.depth !== null)).length,
    sitesProbed: probed.length,
    bleedingSites,
    plaqueSites,
    suppurationSites: count((s) => s.suppuration),
    bleedingPercent: ratio(bleedingSites * 100, probed.length),
    plaquePercent: ratio(plaqueSites * 100, probed.length),
    meanDepth: ratio(probed.reduce((a, s) => a + (s.depth ?? 0), 0), probed.length),
    meanAttachmentLevel: ratio(levels.reduce((a, v) => a + v, 0), levels.length),
    sitesDepth4: count((s) => (s.depth ?? 0) >= 4),
    sitesDepth6: count((s) => (s.depth ?? 0) >= 6),
  }
}

/**
 * The order in which entry advances.
 * surface: one continuous sweep — upper buccal, upper palatal back, lower lingual, lower buccal back.
 * tooth: all six sites of a tooth before the next one.
 */
export function entryPath(mode: PathMode, chart: Chart): Position[] {
  const present = (list: number[]) => list.filter((t) => !chart[t]?.missing)
  const sweep = (list: number[], surface: Surface, reverse: boolean) => {
    const out = present(list).flatMap((tooth) => displaySites(tooth, surface).map((site) => ({ tooth, site })))
    return reverse ? out.reverse() : out
  }
  if (mode === 'surface') {
    return [
      ...sweep(UPPER, 'buccal', false), ...sweep(UPPER, 'lingual', true),
      ...sweep(LOWER, 'lingual', false), ...sweep(LOWER, 'buccal', true),
    ]
  }
  return present([...UPPER, ...[...LOWER].reverse()]).flatMap((tooth) =>
    [...displaySites(tooth, 'buccal'), ...displaySites(tooth, 'lingual')].map((site) => ({ tooth, site })))
}

export interface Cursor extends Position { field: Field }

/** Next cell to fill. With `both`, depth is followed by recession of the same site. Stays put at the end. */
export function advance(path: Position[], cursor: Cursor, both: boolean, step: 1 | -1 = 1): Cursor {
  if (both && step === 1 && cursor.field === 'depth') return { ...cursor, field: 'recession' }
  if (both && step === -1 && cursor.field === 'recession') return { ...cursor, field: 'depth' }
  const index = path.findIndex((p) => p.tooth === cursor.tooth && p.site === cursor.site)
  const next = path[index + step]
  if (index < 0 || !next) return cursor
  const field: Field = both ? (step === 1 ? 'depth' : 'recession') : cursor.field
  return { ...next, field }
}

/** Parses a typed value; null when it is not a whole number inside the range of the field. */
export function parseValue(text: string, field: Field): number | null {
  if (!/^-?\d{1,2}$/.test(text)) return null
  const value = Number(text)
  const [min, max] = LIMITS[field]
  return value >= min && value <= max ? value : null
}
