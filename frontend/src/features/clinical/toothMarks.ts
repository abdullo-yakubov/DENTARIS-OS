import type { ToothEntryKind } from '@/lib/types'

export type MarkShape = 'circle' | 'diamond' | 'square' | 'triangle' | 'ring'
/** Marker = letter + shape, never colour alone. In 3D the kind also has a colour and a pattern (see `patterns` in teeth3d/materials.ts). */
export const MARK: Record<ToothEntryKind, { letter: string; shape: MarkShape; color: string; pattern: number }> = {
  Finding: { letter: 'F', shape: 'circle', color: '#f5b94e', pattern: 0 },
  Diagnosis: { letter: 'D', shape: 'diamond', color: '#ff6b6b', pattern: 1 },
  ExistingRestoration: { letter: 'R', shape: 'square', color: '#6aa6f5', pattern: 2 },
  PlannedProcedure: { letter: 'P', shape: 'triangle', color: '#c084fc', pattern: 3 },
  CompletedProcedure: { letter: 'C', shape: 'ring', color: '#34d399', pattern: 4 },
}
export const KIND_ORDER: ToothEntryKind[] = ['Finding', 'Diagnosis', 'ExistingRestoration', 'PlannedProcedure', 'CompletedProcedure']
