export interface SetupStatus { initialized: boolean; canRegisterOrganization: boolean }
export interface CurrentUser {
  id: string; email: string; fullName: string; organizationId: string; clinicId: string | null
  roles: string[]; permissions: string[]
}
export interface ClinicSettings {
  organizationId: string; organizationName: string; countryCode: string; timeZoneId: string; currencyCode: string
  defaultLocale: string; clinicId: string; clinicName: string; address: string | null; phone: string | null
  email: string | null; workdayStart: string; workdayEnd: string; slotMinutes: number
}
export interface UserDto { id: string; email: string; fullName: string; roles: string[]; isActive: boolean }
export interface Patient {
  id: string; number: number; lastName: string; firstName: string; middleName: string | null; birthDate: string | null
  sex: string; phone: string | null; email: string | null; address: string | null; note: string | null
  isArchived: boolean; createdAt: string
}
export interface PatientInput {
  lastName: string; firstName: string; middleName: string | null; birthDate: string | null; sex: string | null
  phone: string | null; email: string | null; address: string | null; note: string | null
}
export interface DuplicateCandidate { id: string; number: number; fullName: string; birthDate: string | null; phone: string | null }
export interface CreatePatientResult { patient: Patient; possibleDuplicates: DuplicateCandidate[] }
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export type AppointmentStatus = 'Scheduled' | 'Confirmed' | 'Arrived' | 'InProgress' | 'Completed' | 'Cancelled' | 'NoShow'
export interface Appointment {
  id: string; patientId: string; patientName: string; dentistId: string; dentistName: string
  startsAt: string; endsAt: string; status: AppointmentStatus; reason: string | null
}
export interface Dentist { id: string; fullName: string }
export interface AuditRow { id: string; action: string; entityType: string; entityId: string | null; userId: string | null; occurredAt: string; reason: string | null }

export const ROLES = ['Owner', 'Administrator', 'Dentist', 'Receptionist', 'Manager'] as const

export type ToothEntryKind = 'Finding' | 'Diagnosis' | 'ExistingRestoration' | 'PlannedProcedure' | 'CompletedProcedure'
export interface ToothEntry {
  id: string; tooth: number; surfaces: string; kind: ToothEntryKind; code: string; note: string | null
  recordedById: string; recordedAt: string; sourceEntryId: string | null
  resolvedAt: string | null; resolvedById: string | null; resolutionReason: string | null
}

export type RecordType = 'Anamnesis' | 'Examination' | 'TreatmentProtocol' | 'Consent' | 'Recommendation' | 'Note'
export type RecordStatus = 'Draft' | 'Approved' | 'Amended' | 'Archived'
export interface MedicalRecordSummary { id: string; type: RecordType; title: string; status: RecordStatus; currentVersion: number; createdAt: string; updatedAt: string }
export interface MedicalRecordVersion { number: number; title: string; content: string; authorId: string; reason: string | null; state: 'Draft' | 'Approved'; createdAt: string; approvedAt: string | null; approvedById: string | null }
export interface MedicalRecord { id: string; patientId: string; type: RecordType; status: RecordStatus; currentVersion: number; archiveReason: string | null; versions: MedicalRecordVersion[] }

export type InvoiceStatus = 'Draft' | 'Issued' | 'Voided'
export type PaymentMethod = 'Cash' | 'Card' | 'Transfer'
export interface InvoiceLine { id: string; description: string; quantity: number; unitPrice: number; tooth: number | null; total: number }
export interface InvoicePayment { id: string; kind: 'Payment' | 'Reversal'; amount: number; method: string; reversesPaymentId: string | null; reason: string | null; recordedById: string; createdAt: string }
export interface InvoiceSummary { id: string; number: number; patientId: string; currency: string; status: InvoiceStatus; total: number; paid: number; balance: number; createdAt: string }
export interface Invoice extends InvoiceSummary { issuedAt: string | null; voidReason: string | null; lines: InvoiceLine[]; payments: InvoicePayment[] }
export interface PatientFile { id: string; fileName: string; contentType: string; sizeBytes: number; sha256: string; uploadedById: string; createdAt: string; archivedAt: string | null; archiveReason: string | null }

export interface HealthItem { id: string; kind: string; name: string; severity: string; note: string | null; recordedById: string; recordedAt: string; resolvedAt: string | null; resolvedById: string | null; resolutionReason: string | null }

export interface Analytics {
  currency: string; revenue: Array<{ month: string; billed: number; collected: number }>; outstandingDebt: number; openInvoices: number
  appointmentsByStatus: Array<{ status: string; count: number }>
  dentistLoad: Array<{ dentistId: string; name: string; completed: number; scheduled: number; cancelled: number }>; weekday: number[]
}
export interface StockItem { id: string; name: string; unit: string; minLevel: number; onHand: number; expiredQuantity: number; nextExpiry: string | null; low: boolean }
export interface StockBatch { id: string; batchNumber: string; expiresOn: string | null; received: number; remaining: number; unitCost: number; expired: boolean }
export interface StockMovement { id: string; batchId: string; batchNumber: string; kind: string; quantity: number; reason: string | null; userId: string; at: string }
export interface PlanItem { id: string; description: string; tooth: number | null; price: number; doneAt: string | null }
export interface TreatmentPlan { id: string; patientId: string; title: string; status: string; total: number; consentGivenBy: string | null; consentAt: string | null; declineReason: string | null; createdAt: string; items: PlanItem[] }

export interface Chair { id: string; name: string; isActive: boolean }
export interface Room { id: string; name: string; isActive: boolean; chairs: Chair[] }
export interface Branch { id: string; name: string; address: string | null; phone: string | null; isPrimary: boolean; rooms: Room[] }
