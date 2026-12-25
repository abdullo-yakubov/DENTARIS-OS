import { P } from '@/lib/auth'

export type PatientTab = 'overview' | 'teeth' | 'records' | 'specialty' | 'documents' | 'finance'

const TABS: { id: PatientTab; permission?: string }[] = [
  { id: 'overview' },
  { id: 'teeth', permission: P.clinicalRead },
  { id: 'records', permission: P.clinicalRead },
  { id: 'specialty', permission: P.clinicalRead },
  { id: 'documents', permission: P.patientsRead },
  { id: 'finance', permission: P.financeRead },
]

export const visibleTabs = (can: (permission: string) => boolean): PatientTab[] =>
  TABS.filter((t) => !t.permission || can(t.permission)).map((t) => t.id)

/** The `?tab=` value if this user may see it, otherwise the overview. */
export const pickTab = (requested: string | null, allowed: PatientTab[]): PatientTab =>
  allowed.find((t) => t === requested) ?? 'overview'

/** Keyboard movement within the tab list; null for keys that are not handled. */
export function stepTab(key: string, current: PatientTab, tabs: PatientTab[]): PatientTab | null {
  const i = tabs.indexOf(current)
  const at = (n: number) => tabs[(n + tabs.length) % tabs.length] ?? null
  if (key === 'ArrowRight') return at(i + 1)
  if (key === 'ArrowLeft') return at(i - 1)
  if (key === 'Home') return at(0)
  if (key === 'End') return at(tabs.length - 1)
  return null
}
