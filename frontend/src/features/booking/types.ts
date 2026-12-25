export type BookingStatus = 'New' | 'Confirmed' | 'Declined'

export interface BookingSettings {
  slug: string; enabled: boolean; durationMinutes: number; horizonDays: number; leadHours: number
  message: string | null; version: number; holdMinutes: number
}
export interface PatientMatch { patientId: string; number: number; fullName: string }
export interface BookingRequest {
  id: string; reference: string; status: BookingStatus; dentistId: string; dentistName: string
  startsAt: string; durationMinutes: number; lastName: string; firstName: string; phone: string
  comment: string | null; createdAt: string; slotFree: boolean | null; matches: PatientMatch[]
  patientId: string | null; appointmentId: string | null; declineReason: string | null
  handledByName: string | null; handledAt: string | null
  /** The time is softly held for this request on the public page. */
  heldUntil: string | null; heldByOther: boolean
}
export interface BookingRequestPage { items: BookingRequest[]; hasMore: boolean }
export interface BookingHold {
  requestId: string; dentistId: string; startsAt: string; durationMinutes: number; heldUntil: string
}
export interface PublicDentist { id: string; name: string; specialization: string | null }
export interface PublicBookingInfo {
  clinicName: string; message: string | null; durationMinutes: number; timeZone: string
  firstDate: string; lastDate: string; dentists: PublicDentist[]
}
export interface PublicSlot { dentistId: string; startsAt: string }
export interface PublicReceipt { reference: string; startsAt: string }
