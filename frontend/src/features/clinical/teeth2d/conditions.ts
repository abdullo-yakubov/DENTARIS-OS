// Which drawing a chart entry gets on top of the mark of its kind.
// The server stores only the kind, the surfaces and a free-text code, so a drawing appears only when the whole code
// is one of the words below; anything else keeps just the kind mark. The vocabulary is UNVALIDATED.
import type { ToothEntry, ToothEntryKind } from '@/lib/types'
import { parseSurfaces, type SurfaceId } from '../teeth3d/anatomy'

export type ConditionType = 'caries' | 'filling' | 'crown' | 'implant' | 'rootCanal' | 'missing' | 'extraction'
export const CONDITION_TYPES: readonly ConditionType[] = ['caries', 'filling', 'crown', 'implant', 'rootCanal', 'missing', 'extraction']
export interface Condition { type: ConditionType; planned: boolean; surfaces: SurfaceId[] }

const WORDS: Record<ConditionType, readonly string[]> = {
  caries: ['caries', 'кариес'],
  filling: ['filling', 'пломба'],
  crown: ['crown', 'коронка'],
  implant: ['implant', 'имплант'],
  rootCanal: ['rct', 'root_canal', 'endo'],
  missing: ['missing', 'absent', 'отсутствует'],
  extraction: ['extraction', 'удаление'],
}
/** ICD-10 K02 (dental caries). */
const ICD_CARIES = /^k02(\.\d)?$/

export function typeOfCode(code: string): ConditionType | undefined {
  const word = code.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (ICD_CARIES.test(word)) return 'caries'
  return CONDITION_TYPES.find((type) => WORDS[type].includes(word))
}

const SEEN: readonly ToothEntryKind[] = ['Finding', 'ExistingRestoration', 'CompletedProcedure']

/** What one entry lets the chart draw; undefined when its kind and code do not state it. */
export function conditionOf(entry: ToothEntry): Condition | undefined {
  const type = typeOfCode(entry.code)
  if (!type) return undefined
  const kind = entry.kind
  const make = (as: ConditionType, planned = false): Condition => ({ type: as, planned, surfaces: parseSurfaces(entry.surfaces) })
  switch (type) {
    case 'caries': return kind === 'Finding' || kind === 'Diagnosis' ? make(type) : undefined
    case 'missing': return kind === 'Finding' || kind === 'Diagnosis' ? make(type) : undefined
    // A completed extraction means the tooth is gone.
    case 'extraction': return kind === 'PlannedProcedure' ? make(type, true) : kind === 'CompletedProcedure' ? make('missing') : undefined
    default: return kind === 'PlannedProcedure' ? make(type, true) : SEEN.includes(kind) ? make(type) : undefined
  }
}

/** Distinct conditions of the entries in force; existing and planned stay separate. */
export function conditionsOf(active: ToothEntry[]): Condition[] {
  const all = new Map<string, Condition>()
  for (const entry of active) {
    const next = conditionOf(entry)
    if (!next) continue
    const key = `${next.type}:${next.planned}`
    const found = all.get(key)
    all.set(key, found ? { ...found, surfaces: [...new Set([...found.surfaces, ...next.surfaces])] } : next)
  }
  return [...all.values()]
}
