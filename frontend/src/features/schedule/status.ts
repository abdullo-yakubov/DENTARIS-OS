import type { AppointmentStatus } from '@/lib/types'

export const statusTone = (s: AppointmentStatus) =>
  s === 'Completed' ? 'success' : s === 'Cancelled' || s === 'NoShow' ? 'danger' : s === 'InProgress' ? 'brand' : s === 'Arrived' ? 'warning' : s === 'Confirmed' ? 'blue' : 'neutral'
