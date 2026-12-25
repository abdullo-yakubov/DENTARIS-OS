export const MERGE_FIELDS = ['LastName', 'FirstName', 'MiddleName', 'BirthDate', 'Sex', 'Phone', 'Email', 'Address', 'Note'] as const
export type MergeField = (typeof MERGE_FIELDS)[number]

export type MergeCard = {
  id: string; number: number; lastName: string; firstName: string; middleName: string | null; birthDate: string | null
  sex: string; phone: string | null; email: string | null; address: string | null; note: string | null; isArchived: boolean; createdAt: string
}
export type MergeReason = { code: string; points: number }
export type MergeCandidate = { first: MergeCard; second: MergeCard; score: number; reasons: MergeReason[] }
export type MergeCompare = {
  master: MergeCard; merged: MergeCard; score: number; reasons: MergeReason[]
  counts: { kind: string; master: number; merged: number }[]; requiresClinicalReview: boolean; blockers: string[]
}
export type MergeRecord = {
  id: string; masterId: string; masterNumber: number; masterName: string; mergedId: string; mergedNumber: number; mergedName: string
  reason: string; mergedBy: string; mergedAt: string; movedRows: number; undoneAt: string | null; undoReason: string | null
}

export const fieldValue = (card: MergeCard, field: MergeField): string =>
  String(card[(field.charAt(0).toLowerCase() + field.slice(1)) as keyof MergeCard] ?? '')
