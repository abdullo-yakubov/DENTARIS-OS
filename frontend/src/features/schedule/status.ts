import type { AppointmentStatus } from '@/lib/types'

export const statusTone = (s: AppointmentStatus) =>
  s === 'Completed' ? 'success' : s === 'Cancelled' || s === 'NoShow' ? 'danger' : s === 'InProgress' ? 'brand' : s === 'Arrived' ? 'warning' : s === 'Confirmed' ? 'blue' : 'neutral'

const NEXT: Partial<Record<AppointmentStatus, AppointmentStatus>> = { Scheduled: 'Confirmed', Confirmed: 'Arrived', Arrived: 'InProgress', InProgress: 'Completed' }
/** The one-click step. The server still decides whether it is allowed. */
export const nextStatus = (s: AppointmentStatus) => NEXT[s]

/** Only these may change time, dentist or chair. */
export const isMovable = (s: AppointmentStatus) => s === 'Scheduled' || s === 'Confirmed'

export const isFreed = (s: AppointmentStatus) => s === 'Cancelled' || s === 'NoShow'

const TARGETS: Record<AppointmentStatus, AppointmentStatus[]> = {
  Scheduled: ['Confirmed', 'Arrived', 'NoShow'],
  Confirmed: ['Arrived', 'NoShow'],
  Arrived: ['InProgress'],
  InProgress: ['Completed'],
  Completed: [], Cancelled: [], NoShow: [],
}
/** Status changes offered in the visit menu (cancel is separate because it needs a reason). */
export const statusTargets = (s: AppointmentStatus) => TARGETS[s]
export const isCancellable = (s: AppointmentStatus) => TARGETS[s].length > 0
