import type { AppointmentStatus } from '@/lib/types'
import type { Visit } from './types'

/** What a view can ask the page to do with a visit. */
export interface VisitHandlers {
  busyId: string | null
  setStatus: (visit: Visit, status: AppointmentStatus) => void
  move: (visit: Visit) => void
  cancel: (visit: Visit) => void
}
