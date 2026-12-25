export const CHANNELS = ['WhatsApp', 'Telegram', 'Sms', 'Phone', 'Email'] as const
export const KINDS = ['Reminder', 'FollowUp', 'Debt', 'Birthday'] as const
export const STATUSES = ['Prepared', 'Sent', 'Cancelled', 'Failed'] as const
export const SOURCES = ['Verbal', 'Written', 'Online', 'Messenger', 'Other'] as const
export const PLACEHOLDERS = ['firstName', 'clinicName', 'clinicPhone', 'date', 'time', 'amount'] as const

export type Channel = (typeof CHANNELS)[number]
export type Kind = (typeof KINDS)[number]
export type Status = (typeof STATUSES)[number]
export type Source = (typeof SOURCES)[number]

export interface OutboxMessage {
  id: string; patientId: string; patientName: string; channel: Channel; kind: Kind; language: string; address: string; body: string
  status: Status; createdAt: string; notBefore: string; canSendNow: boolean
  statusChangedAt: string | null; statusChangedByName: string | null; statusReason: string | null
}
export interface PrepareResult { outcome: 'Prepared' | 'AlreadyPrepared' | 'NoConsent' | 'NoAddress' | 'PatientUnavailable'; messageId: string | null }
export interface RemindersResult { date: string; prepared: number; alreadyPrepared: number; noConsent: number; noAddress: number }
export interface ConsentRecord { channel: Channel; granted: boolean; source: Source; note: string | null; recordedAt: string; recordedByName: string | null }
export interface PatientConsent { patientId: string; current: ConsentRecord[]; history: ConsentRecord[] }
export interface Template { kind: Kind; language: string; body: string; isDefault: boolean }
export interface MessagingSettings { quietStart: string; quietEnd: string; gatewayConnected: boolean }
