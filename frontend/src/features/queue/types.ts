export type TicketState = 'Waiting' | 'Called' | 'InService' | 'Done' | 'Skipped'
export type QueueWarning = 'none' | 'delayed' | 'late'

export interface QueueTicket {
  id: string; appointmentId: string; patientId: string; code: string; state: TicketState
  patientName: string; dentistId: string; dentistName: string
  startsAt: string; arrivedAt: string; startedAt: string | null; calledAt: string | null; finishedAt: string | null
  chairId: string | null; place: string | null; callCount: number
  estimatedStart: string | null; estimatedWaitMinutes: number | null; delayMinutes: number; warning: QueueWarning
}
export interface Queue { date: string; serverTime: string; tickets: QueueTicket[] }
export interface QueuePlace { chairId: string; label: string }

export interface BoardSettings {
  title: string | null; languages: string[]; showWait: boolean; soundDefault: boolean; hasLink: boolean; issuedAt: string | null
}
export interface BoardToken { token: string; issuedAt: string }

export interface PublicTicket {
  code: string; state: TicketState; place: string | null; estimatedWaitMinutes: number | null; calledAt: string | null
}
export interface PublicBoard {
  clinicName: string; title: string | null; languages: string[]; soundDefault: boolean; timeZoneId: string
  serverTime: string; tickets: PublicTicket[]
}
