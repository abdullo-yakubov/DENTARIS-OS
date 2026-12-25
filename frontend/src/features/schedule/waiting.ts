import type { AppointmentStatus } from '@/lib/types'

export const LONG_WAIT_MINUTES = 15
export const VERY_LONG_WAIT_MINUTES = 30

export type WaitLevel = 'normal' | 'long' | 'veryLong'
export const waitLevel = (minutes: number): WaitLevel =>
  minutes >= VERY_LONG_WAIT_MINUTES ? 'veryLong' : minutes >= LONG_WAIT_MINUTES ? 'long' : 'normal'

/** While the patient waits the timer runs; afterwards the server's figure is shown. */
export function waitingMinutes(v: { status: AppointmentStatus; arrivedAt: string | null; waitMinutes: number | null }, now: number): number | null {
  if (v.status === 'Arrived' && v.arrivedAt) return Math.max(0, Math.floor((now - Date.parse(v.arrivedAt)) / 60_000))
  return v.waitMinutes
}
