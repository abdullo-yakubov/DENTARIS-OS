export interface WaitItem {
  id: string; patientId: string; patientName: string; phone: string | null; dentistId: string | null; dentistName: string | null
  preferredFrom: string | null; preferredTo: string | null; note: string | null; status: string; appointmentId: string | null; createdAt: string
}
export interface Reminder { appointmentId: string; patientId: string; patientName: string; phone: string | null; dentistName: string; startsAt: string; status: string }
