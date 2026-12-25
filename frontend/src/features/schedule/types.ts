/** DTOs of the Schedule API (see docs/design/BUILD_CONTRACTS.md). Times are ISO UTC, percentages 0-100. */
import type { AppointmentStatus } from '@/lib/types'

export interface ScheduleSummary {
  capacityMinutes: number; bookedMinutes: number; utilizationPercent: number; total: number; completed: number
  waitingNow: number; inProgress: number; noShows: number; cancelled: number
  averageWaitMinutes: number | null; longestWaitMinutes: number | null; waitSamples: number
}
export interface Load { bookedMinutes: number; capacityMinutes: number; utilizationPercent: number }
export interface DentistLoad extends Load { dentistId: string; name: string }
export interface ChairLoad extends Load { chairId: string; name: string }
export interface Visit {
  id: string; patientId: string; patientName: string; phone: string | null; dentistId: string; dentistName: string
  chairId: string | null; chairName: string | null; startsAt: string; endsAt: string; status: AppointmentStatus; reason: string | null
  arrivedAt: string | null; startedAt: string | null; completedAt: string | null; waitMinutes: number | null; previousNoShows: number
}
export interface ScheduleDay {
  date: string; dayStart: string; dayEnd: string; slotMinutes: number
  summary: ScheduleSummary; dentists: DentistLoad[]; chairs: ChairLoad[]; visits: Visit[]
}
export interface FreeSlot { dentistId: string; dentistName: string; startsAt: string; endsAt: string; score: number; reasons: string[] }
export interface Candidate {
  source: 'waitlist' | 'plan'; id: string; patientId: string; patientName: string; phone: string | null
  score: number; reasons: string[]; note: string | null
}
/** A concrete time that can be offered to a patient. */
export interface OpenSlot { dentistId: string; startsAt: string; durationMinutes: number; chairId: string | null }
