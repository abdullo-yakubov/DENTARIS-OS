export const KINDS = ['Consent', 'Contract', 'Act', 'Memo', 'Other'] as const
export type DocumentKind = (typeof KINDS)[number]
export type DocumentStatus = 'Draft' | 'Signed' | 'Voided'

export interface DocumentTemplate {
  id: string; kind: DocumentKind; title: string; body: string; language: string; version: number
  isApproved: boolean; approvedByName: string | null; approvedAt: string | null
  isArchived: boolean; isStarter: boolean; updatedAt: string
}

export interface PatientDocument {
  id: string; kind: DocumentKind; title: string; language: string; status: DocumentStatus; textApproved: boolean; templateVersion: number
  createdAt: string; createdByName: string; signedBy: string | null; signedAt: string | null
  voidReason: string | null; voidedAt: string | null
  /** Holds a treatment plan or other clinical data: only clinicians may open it. */
  needsClinical: boolean
  /** The voided document this one replaced. */
  replacesId: string | null
  /** The text was not approved when issued and the form has been approved since. */
  canReissue: boolean
}

export interface PatientDocumentDetail extends PatientDocument { body: string; patientId: string; patientName: string; clinicName: string }

export interface DocumentPlaceholder { key: string; needsClinical: boolean }

export const TEMPLATES_URL = '/api/document-templates'
export const templatesKey = ['document-templates'] as const

/** Mirrors the server rule, only to avoid offering forms the server would refuse. */
export const isClinicalText = (body: string) => /\{\{\s*plan_(items|total)\s*\}\}/.test(body)

/** Same visible blank line as the server renderer. */
export const BLANK = '____________'

export const languageName = (code: string) => ({ ru: 'Русский', tg: 'Тоҷикӣ', en: 'English' })[code] ?? code
