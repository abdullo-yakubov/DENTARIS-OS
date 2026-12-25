/** Pure presentation rules of the profile page. Roles only decide order and wording; access is decided by permissions. */

export const ROLE_PRIORITY = ['Owner', 'Administrator', 'Dentist', 'Manager', 'Receptionist'] as const
export type ProfileRole = (typeof ROLE_PRIORITY)[number]

/** The role that shapes the page when a person holds several. */
export const primaryRole = (roles: string[]): ProfileRole | null => ROLE_PRIORITY.find((r) => roles.includes(r)) ?? null

export type ShortcutKey = 'analytics' | 'people' | 'settings' | 'payroll' | 'cash' | 'audit' | 'booking' | 'myDay' | 'patients' | 'schedule' | 'waitlist' | 'inventory'

/** Candidates in the order of the person's daily work; the page still filters them by permission. */
export const ROLE_SHORTCUTS: Record<ProfileRole, ShortcutKey[]> = {
  Owner: ['analytics', 'people', 'payroll', 'settings', 'cash', 'audit'],
  Administrator: ['people', 'settings', 'booking', 'cash', 'payroll', 'audit'],
  Dentist: ['myDay', 'patients', 'inventory'],
  Manager: ['analytics', 'patients', 'schedule', 'inventory', 'audit'],
  Receptionist: ['schedule', 'patients', 'waitlist', 'booking', 'cash'],
}

/**
 * Column spans in a six-column grid so that no tile is left alone in a row:
 * rows of three, with the tail laid out as rows of two.
 */
export function statSpans(count: number): number[] {
  if (count === 1) return [6]
  const halves = count % 3 === 0 ? 0 : count % 3 === 2 ? 2 : 4
  return Array.from({ length: count }, (_, i) => (i < count - halves ? 2 : 3))
}

export const PERMISSION_AREAS = ['patients', 'schedule', 'clinical', 'money', 'inventory', 'management', 'ai', 'other'] as const
export type PermissionArea = (typeof PERMISSION_AREAS)[number]

const AREA_OF: Record<string, PermissionArea> = {
  patients: 'patients', appointments: 'schedule', clinical: 'clinical', finance: 'money', payroll: 'money',
  inventory: 'inventory', users: 'management', clinic: 'management', audit: 'management', ai: 'ai',
}

/** Permissions ("finance.read") grouped by area, in a stable order; empty areas are left out. */
export function groupPermissions(permissions: string[]): { area: PermissionArea; permissions: string[] }[] {
  const areaOf = (p: string) => AREA_OF[p.split('.')[0] ?? ''] ?? 'other'
  return PERMISSION_AREAS
    .map((area) => ({ area, permissions: permissions.filter((p) => areaOf(p) === area).sort() }))
    .filter((g) => g.permissions.length > 0)
}
