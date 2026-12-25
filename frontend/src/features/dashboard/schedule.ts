/** Types of the schedule, inventory and waitlist reads used on the home page, plus pure selectors. */
import type { AppointmentStatus } from '@/lib/types'

export interface ScheduleVisit {
  id: string; patientId: string; patientName: string; phone: string | null; dentistId: string; dentistName: string
  chairId: string | null; chairName: string | null; startsAt: string; endsAt: string; status: AppointmentStatus; reason: string | null
  arrivedAt: string | null; startedAt: string | null; completedAt: string | null; waitMinutes: number | null; previousNoShows: number
}
export interface ResourceLoad { name: string; bookedMinutes: number; capacityMinutes: number; utilizationPercent: number }
export interface ScheduleDay {
  date: string; dayStart: string; dayEnd: string; slotMinutes: number
  summary: {
    capacityMinutes: number; bookedMinutes: number; utilizationPercent: number; total: number; completed: number
    waitingNow: number; inProgress: number; noShows: number; cancelled: number
    averageWaitMinutes: number | null; longestWaitMinutes: number | null; waitSamples: number
  }
  dentists: (ResourceLoad & { dentistId: string })[]
  chairs: (ResourceLoad & { chairId: string })[]
  visits: ScheduleVisit[]
}
export interface Reminder { appointmentId: string; patientId: string; patientName: string; phone: string | null; dentistName: string; startsAt: string; status: string }
export interface StockForecast {
  itemId: string; name: string; unit: string; onHand: number; daysLeft: number | null; suggestedOrder: number | null
  status: 'out' | 'order_now' | 'order_soon' | 'ok' | 'no_data'
}
export interface WaitEntry { id: string; status: string }

/** Minutes a patient has been waiting since arrival; falls back to the server's figure. */
export function waitedMinutes(visit: Pick<ScheduleVisit, 'arrivedAt' | 'waitMinutes'>, now: number): number {
  if (!visit.arrivedAt) return visit.waitMinutes ?? 0
  return Math.max(0, Math.floor((now - Date.parse(visit.arrivedAt)) / 60_000))
}

/** Arrived and not yet started, longest wait first. */
export const waitingVisits = (visits: ScheduleVisit[], now: number) =>
  visits.filter((v) => v.status === 'Arrived').sort((a, b) => waitedMinutes(b, now) - waitedMinutes(a, now))

export const inProgressVisits = (visits: ScheduleVisit[]) => visits.filter((v) => v.status === 'InProgress')

/** Visits still ahead (not arrived, not over), earliest first. */
export const nextVisits = (visits: ScheduleVisit[], now: number) =>
  visits
    .filter((v) => (v.status === 'Scheduled' || v.status === 'Confirmed') && Date.parse(v.endsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))

export type DayPart = 'morning' | 'day' | 'evening' | 'night'
export const dayPart = (hour: number): DayPart => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'day' : hour >= 18 && hour < 23 ? 'evening' : 'night')
