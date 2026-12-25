// What the 2D chart shows for each tooth. Surface marks follow the same priority as the 3D view (`paintOf`).
import type { ToothEntry, ToothEntryKind } from '@/lib/types'
import type { SurfaceId } from '../teeth3d/anatomy'
import { activeAt, paintOf } from '../teeth3d/record'
import { KIND_ORDER, MARK } from '../toothMarks'
import { conditionsOf, type Condition } from './conditions'

export interface Mark { kind: ToothEntryKind; resolved: boolean }
export interface ToothRecord {
  entries: ToothEntry[]
  /** Kinds in legend order; `resolved` when no entry of the kind is in force. */
  kinds: Mark[]
  surfaces: Partial<Record<SurfaceId, Mark>>
  /** Drawings stated by entries in force, see `conditions.ts`. */
  conditions: Condition[]
}

export function chartRecords(entries: ToothEntry[], filter: ToothEntryKind | null = null): Map<number, ToothRecord> {
  const all = new Map<number, ToothRecord>()
  const at = (tooth: number) => {
    const record = all.get(tooth) ?? { entries: [], kinds: [], surfaces: {}, conditions: [] }
    all.set(tooth, record)
    return record
  }
  for (const e of entries) at(e.tooth).entries.push(e)

  const shown = filter ? entries.filter((e) => e.kind === filter) : entries
  const active = activeAt(shown, null)
  // Resolved first, so that an entry in force always wins the surface.
  for (const [list, resolved] of [[shown.filter((e) => e.resolvedAt), true], [active, false]] as const) {
    for (const [tooth, paint] of paintOf(list)) {
      for (const [surface, mark] of Object.entries(paint)) {
        const kind = KIND_ORDER.find((k) => MARK[k].pattern === mark.pattern)
        if (kind) at(tooth).surfaces[surface as SurfaceId] = { kind, resolved }
      }
    }
  }
  for (const [tooth, record] of all) {
    record.conditions = conditionsOf(active.filter((e) => e.tooth === tooth))
    record.kinds = KIND_ORDER.flatMap((kind) => {
      const found = shown.filter((e) => e.tooth === tooth && e.kind === kind)
      return found.length ? [{ kind, resolved: found.every((e) => e.resolvedAt) }] : []
    })
  }
  return all
}

/** Entries in force per kind on the given teeth. */
export function kindCounts(entries: ToothEntry[], teeth: number[]): Record<ToothEntryKind, number> {
  const counts: Record<ToothEntryKind, number> = { Finding: 0, Diagnosis: 0, ExistingRestoration: 0, PlannedProcedure: 0, CompletedProcedure: 0 }
  for (const e of activeAt(entries, null)) if (teeth.includes(e.tooth)) counts[e.kind]++
  return counts
}
