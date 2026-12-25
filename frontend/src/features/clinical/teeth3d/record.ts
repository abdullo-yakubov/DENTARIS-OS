// What the chart journal says about the teeth at one moment. Only counts what is written; nothing is inferred from codes.
import type { ToothEntry, ToothEntryKind } from '@/lib/types'
import { MARK } from '../toothMarks'
import { parseSurfaces, SURFACES, type SurfaceId } from './anatomy'
import type { ToothPaint } from './jaws'

/** One surface shows one mark: the one that needs attention first. */
const PRIORITY: ToothEntryKind[] = ['Diagnosis', 'Finding', 'PlannedProcedure', 'ExistingRestoration', 'CompletedProcedure']
const CHOSEN = { color: '#2dd4bf', pattern: 2 }

/** Entries in force at time `at` (ms), or now when it is null. */
export const activeAt = (entries: ToothEntry[], at: number | null) => entries.filter((e) => at === null ? !e.resolvedAt
  : Date.parse(e.recordedAt) <= at && (!e.resolvedAt || Date.parse(e.resolvedAt) > at))

export function paintOf(active: ToothEntry[], chosen?: { tooth: number; surfaces: SurfaceId[] }): Map<number, ToothPaint> {
  const all = new Map<number, ToothPaint>(), at = (tooth: number) => { const p = all.get(tooth) ?? {}; all.set(tooth, p); return p }
  for (const kind of [...PRIORITY].reverse()) for (const e of active) {
    if (e.kind === kind) for (const s of parseSurfaces(e.surfaces)) at(e.tooth)[s] = MARK[kind]
  }
  if (chosen) for (const s of chosen.surfaces) at(chosen.tooth)[s] = CHOSEN
  return all
}

export function kindsByTooth(active: ToothEntry[]): Map<number, Set<ToothEntryKind>> {
  const all = new Map<number, Set<ToothEntryKind>>()
  for (const e of active) all.set(e.tooth, (all.get(e.tooth) ?? new Set()).add(e.kind))
  return all
}

export const surfacesWithEntries = (active: ToothEntry[], tooth: number): SurfaceId[] => {
  const found = new Set(active.filter((e) => e.tooth === tooth).flatMap((e) => parseSurfaces(e.surfaces)))
  return SURFACES.filter((s) => found.has(s))
}

export interface RecordStats { teeth: number; total: number; kinds: Record<ToothEntryKind, number>; done: number; planned: number }
export function statsOf(active: ToothEntry[], teeth: number[]): RecordStats {
  const shown = active.filter((e) => teeth.includes(e.tooth))
  const kinds: RecordStats['kinds'] = { Finding: 0, Diagnosis: 0, ExistingRestoration: 0, PlannedProcedure: 0, CompletedProcedure: 0 }
  for (const e of shown) kinds[e.kind]++
  return { teeth: new Set(shown.map((e) => e.tooth)).size, total: teeth.length, kinds, done: kinds.CompletedProcedure, planned: kinds.CompletedProcedure + kinds.PlannedProcedure }
}

export const toggleSurface = (text: string, id: SurfaceId) => {
  const now = parseSurfaces(text)
  return SURFACES.filter((s) => (s === id) !== now.includes(s)).join('')
}
