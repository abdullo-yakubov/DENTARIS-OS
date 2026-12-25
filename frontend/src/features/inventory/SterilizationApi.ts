export interface SterileCycle {
  id: string; equipmentId: string; equipmentName: string; batchCode: string; packLabel: string; program: string; runAt: string
  passed: boolean; note: string | null; recallReason: string | null; recalledAt: string | null; expiresOn: string; visits: number
}
export interface SterileUse {
  id: string; cycleId: string; batchCode: string; packLabel: string; runAt: string; equipmentName: string; failed: boolean
  recordedAt: string; recordedByName: string | null; cancelled: boolean; cancelReason: string | null; cancelledByName: string | null; cancelledAt: string | null
}
export interface ExposureReport {
  cycleId: string; batchCode: string; failed: boolean; namesHidden: boolean
  visits: { useId: string; appointmentId: string; visitAt: string; patientId: string | null; patientName: string | null; patientNumber: number | null; phone: string | null }[]
}
export interface SterileAlert { cycleId: string; batchCode: string; packLabel: string; reason: string; recalledAt: string; visits: number }
