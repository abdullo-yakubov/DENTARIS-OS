export const PROFILE_COLORS = ['teal', 'blue', 'violet', 'rose', 'amber', 'slate'] as const
export type ProfileColor = (typeof PROFILE_COLORS)[number]

export interface ProfileStat { key: string; value: number }
export interface Profile {
  id: string; email: string; fullName: string; roles: string[]
  /** Present only on the caller's own profile. */
  permissions?: string[]
  jobTitle: string | null; specialization: string | null; phone: string | null; bio: string | null
  color: string | null; language: string | null; workingSince: string | null
  mfaEnabled: boolean; createdAt: string; stats: ProfileStat[]
}

/** White text stays readable on every shade, in both themes. */
export const AVATAR_CLASS: Record<ProfileColor, string> = {
  teal: 'bg-teal-700', blue: 'bg-blue-600', violet: 'bg-violet-700', rose: 'bg-rose-700', amber: 'bg-amber-700', slate: 'bg-slate-600',
}
export const COVER_CLASS: Record<ProfileColor, string> = {
  teal: 'from-teal-700/30', blue: 'from-blue-600/30', violet: 'from-violet-700/30', rose: 'from-rose-700/30', amber: 'from-amber-700/30', slate: 'from-slate-600/30',
}
export const toColor = (c: string | null): ProfileColor => PROFILE_COLORS.find((x) => x === c) ?? 'teal'
